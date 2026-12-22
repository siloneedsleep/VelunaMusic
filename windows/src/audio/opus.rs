//! Pure-Rust Opus-in-WebM / Ogg decoder ported from `ytm-rs/src/opus.rs`.

use std::io::{Read, Seek, SeekFrom};
use std::num::NonZero;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rusty_opus::OpusDecoder;
use symphonia::core::codecs::CODEC_TYPE_OPUS;
use symphonia::core::formats::{FormatOptions, FormatReader, Packet, SeekMode, SeekTo};
use symphonia::core::io::{MediaSource, MediaSourceStream};
use symphonia::core::units::{Time, TimeBase};
use symphonia::default::formats::{MkvReader, OggReader};

const RATE: u32 = 48_000;
const MAX_FRAME: usize = 5760;
const PREROLL: Duration = Duration::from_millis(80);
const TAIL_BYTES: usize = 8192;

struct Tail {
    base: u64,
    bytes: Vec<u8>,
}

impl Tail {
    fn new(len: u64) -> Self {
        let base = len.saturating_sub(TAIL_BYTES as u64);
        Self {
            base,
            bytes: vec![0; (len - base) as usize],
        }
    }

    fn record(&mut self, pos: u64, data: &[u8]) {
        let end = pos.saturating_add(data.len() as u64);
        if end <= self.base {
            return;
        }
        let src_start = self.base.saturating_sub(pos) as usize;
        let dst_start = pos.saturating_sub(self.base) as usize;
        let n = (data.len() - src_start).min(self.bytes.len().saturating_sub(dst_start));
        self.bytes[dst_start..dst_start + n].copy_from_slice(&data[src_start..src_start + n]);
    }
}

struct BoxedMedia<R: Read + Seek + Send + Sync> {
    reader: R,
    len: u64,
    pos: u64,
    tail: Arc<Mutex<Tail>>,
}

impl<R: Read + Seek + Send + Sync> Read for BoxedMedia<R> {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = self.reader.read(buf)?;
        if n > 0 {
            let start = self.pos;
            self.pos += n as u64;
            if self.pos > self.len.saturating_sub(TAIL_BYTES as u64) {
                if let Ok(mut t) = self.tail.lock() {
                    t.record(start, &buf[..n]);
                }
            }
        }
        Ok(n)
    }
}

impl<R: Read + Seek + Send + Sync> Seek for BoxedMedia<R> {
    fn seek(&mut self, pos: SeekFrom) -> std::io::Result<u64> {
        let p = self.reader.seek(pos)?;
        self.pos = p;
        Ok(p)
    }
}

impl<R: Read + Seek + Send + Sync> MediaSource for BoxedMedia<R> {
    fn is_seekable(&self) -> bool {
        true
    }
    fn byte_len(&self) -> Option<u64> {
        Some(self.len)
    }
}

pub struct OpusSource {
    format: Box<dyn FormatReader>,
    webm: bool,
    track: u32,
    time_base: Option<TimeBase>,
    decoder: OpusDecoder,
    channels: u16,
    buf: Vec<f32>,
    pos: usize,
    skip: usize,
    duration: Option<Duration>,
    pending: Option<Packet>,
    eof: bool,
    tail: Arc<Mutex<Tail>>,
}

impl OpusSource {
    pub fn new<R: Read + Seek + Send + Sync + 'static>(
        mut reader: R,
        len: u64,
        duration_ms: u64,
    ) -> Result<Self, String> {
        let mut magic = [0u8; 4];
        let n = reader.read(&mut magic).map_err(|e| e.to_string())?;
        reader.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
        let webm = !(n >= 4 && &magic == b"OggS");

        let tail = Arc::new(Mutex::new(Tail::new(len)));
        let mss = MediaSourceStream::new(
            Box::new(BoxedMedia {
                reader,
                len,
                pos: 0,
                tail: tail.clone(),
            }),
            Default::default(),
        );
        let format: Box<dyn FormatReader> = if webm {
            Box::new(
                MkvReader::try_new(mss, &FormatOptions::default()).map_err(|e| e.to_string())?,
            )
        } else {
            Box::new(
                OggReader::try_new(
                    mss,
                    &FormatOptions {
                        enable_gapless: true,
                        ..Default::default()
                    },
                )
                .map_err(|e| e.to_string())?,
            )
        };
        let track = format
            .tracks()
            .iter()
            .find(|t| t.codec_params.codec == CODEC_TYPE_OPUS)
            .ok_or_else(|| "No Opus audio track found".to_string())?;
        let head = track.codec_params.extra_data.as_deref().unwrap_or_default();
        let channels = head.get(9).map_or(2, |&c| c as u16);
        if !matches!(channels, 1 | 2) {
            return Err(format!("{channels}-channel Opus is not supported"));
        }
        let pre_skip = head
            .get(10..12)
            .map_or(0, |b| u16::from_le_bytes([b[0], b[1]]) as usize);
        let (track_id, time_base) = (track.id, track.codec_params.time_base);
        let decoder = OpusDecoder::new(RATE as i32, channels as usize)
            .map_err(|e| format!("Opus init error: {e:?}"))?;
        Ok(Self {
            format,
            webm,
            track: track_id,
            time_base,
            decoder,
            channels,
            buf: Vec::new(),
            pos: 0,
            skip: pre_skip * channels as usize,
            duration: (duration_ms > 0).then(|| Duration::from_millis(duration_ms)),
            pending: None,
            eof: false,
            tail,
        })
    }

    fn next_track_packet(&mut self) -> Option<Packet> {
        if self.eof {
            return None;
        }
        loop {
            match self.format.next_packet() {
                Ok(p) if p.track_id() == self.track => return Some(p),
                Ok(_) => continue,
                Err(_) => {
                    self.eof = true;
                    return None;
                }
            }
        }
    }

    fn refill(&mut self) -> bool {
        loop {
            let packet = match self.pending.take() {
                Some(p) => p,
                None => match self.next_track_packet() {
                    Some(p) => p,
                    None => return false,
                },
            };
            self.pending = self.next_track_packet();
            let is_last = self.pending.is_none();
            let ch = self.channels as usize;
            self.buf.resize(MAX_FRAME * ch, 0.0);
            if let Ok(n) = self.decoder.decode(&packet.data, MAX_FRAME, &mut self.buf) {
                let mut frames = n.saturating_sub(packet.trim_end as usize);
                if is_last && self.webm {
                    if let Ok(tail) = self.tail.lock() {
                        frames = frames.saturating_sub(discard_padding_frames(&tail.bytes, &packet.data));
                    }
                }
                self.buf.truncate(frames * ch);
                let drop = self.skip.min(self.buf.len());
                self.skip -= drop;
                self.pos = drop;
                if self.pos < self.buf.len() {
                    return true;
                }
            }
        }
    }
}

impl Iterator for OpusSource {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        if self.pos >= self.buf.len() && !self.refill() {
            return None;
        }
        self.pos += 1;
        Some(self.buf[self.pos - 1])
    }
}

impl rodio::Source for OpusSource {
    fn current_span_len(&self) -> Option<usize> {
        Some((self.buf.len() - self.pos).max(self.channels as usize))
    }

    fn channels(&self) -> rodio::ChannelCount {
        NonZero::new(self.channels).unwrap_or(NonZero::<u16>::MIN)
    }

    fn sample_rate(&self) -> rodio::SampleRate {
        NonZero::new(RATE).unwrap_or(NonZero::<u32>::MIN)
    }

    fn total_duration(&self) -> Option<Duration> {
        self.duration
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), rodio::source::SeekError> {
        let from = pos.saturating_sub(PREROLL);
        let to = SeekTo::Time {
            time: Time::from(from.as_secs_f64()),
            track_id: Some(self.track),
        };
        let seeked = self
            .format
            .seek(SeekMode::Accurate, to)
            .map_err(|e| rodio::source::SeekError::Other(Arc::new(e)))?;
        let at = self.time_base.map_or(from.as_secs_f64(), |tb| {
            let t = tb.calc_time(seeked.actual_ts);
            t.seconds as f64 + t.frac
        });
        let ahead = (pos.as_secs_f64() - at).max(0.0);
        if let Ok(d) = OpusDecoder::new(RATE as i32, self.channels as usize) {
            self.decoder = d;
        }
        self.buf.clear();
        self.pos = 0;
        self.pending = None;
        self.eof = false;
        self.skip = (ahead * RATE as f64) as usize * self.channels as usize;
        Ok(())
    }
}

fn ebml_vint(bytes: &[u8], keep_marker: bool) -> Option<(u64, usize)> {
    let first = *bytes.first()?;
    let len = first.leading_zeros() as usize + 1;
    let max_len = if keep_marker { 4 } else { 8 };
    if len > max_len || bytes.len() < len {
        return None;
    }
    let mask = if keep_marker {
        0xFF
    } else if len == 8 {
        0
    } else {
        (1u8 << (8 - len)) - 1
    };
    let val = bytes[1..len]
        .iter()
        .fold((first & mask) as u64, |v, &b| (v << 8) | b as u64);
    if !keep_marker && val == (1u64 << (7 * len)) - 1 {
        return None;
    }
    Some((val, len))
}

fn parse_block_group(mut body: &[u8], last_packet: &[u8]) -> Option<usize> {
    let (mut matched, mut discard_ns) = (false, None);
    while !body.is_empty() {
        let (id, id_len) = ebml_vint(body, true)?;
        let (len, sz_len) = ebml_vint(&body[id_len..], false)?;
        let len = usize::try_from(len).ok()?;
        let data = body.get(id_len + sz_len..id_len + sz_len + len)?;
        body = &body[id_len + sz_len + len..];
        match id {
            0xA1 => {
                if let Some((_, tn)) = ebml_vint(data, false) {
                    if tn <= 4 && data.get(tn + 3..) == Some(last_packet) {
                        matched = true;
                    }
                }
            }
            0x75A2 if !data.is_empty() && data.len() <= 8 => {
                let sign = if data[0] & 0x80 != 0 { -1i64 } else { 0 };
                discard_ns = Some(data.iter().fold(sign, |v, &b| (v << 8) | b as i64));
            }
            _ => {}
        }
    }
    matched.then(|| match discard_ns {
        Some(ns) if ns > 0 => ((ns as u128 * RATE as u128 + 500_000_000) / 1_000_000_000) as usize,
        _ => 0,
    })
}

fn discard_padding_frames(tail: &[u8], last_packet: &[u8]) -> usize {
    if last_packet.is_empty() {
        return 0;
    }
    for i in (0..tail.len()).rev() {
        if tail[i] != 0xA0 {
            continue;
        }
        let Some((len, sz_len)) = ebml_vint(&tail[i + 1..], false) else {
            continue;
        };
        let Some(body) = usize::try_from(len)
            .ok()
            .and_then(|l| tail.get(i + 1 + sz_len..i + 1 + sz_len + l))
        else {
            continue;
        };
        if let Some(frames) = parse_block_group(body, last_packet) {
            return frames;
        }
    }
    0
}

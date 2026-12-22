//! 2ms lookahead peak limiter ported from `ytm-rs/src/audio/limiter.rs`.
//! Holds peaks at -1 dBFS and releases smoothly over 100ms.

use std::collections::VecDeque;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

const CEILING: f32 = 0.891;
pub const LOOKAHEAD_MS: u32 = 2;
const RELEASE_MS: f32 = 100.0;

pub struct Limiter {
    on: Arc<AtomicBool>,
    channels: usize,
    delay: Vec<f32>,
    at: usize,
    peaks: VecDeque<(u64, f32)>,
    frame: u64,
    lookahead: u64,
    peak: f32,
    idle: bool,
    gain: f32,
    attack: f32,
    release: f32,
}

impl Limiter {
    pub fn new(on: Arc<AtomicBool>, sample_rate: u32, channels: u16) -> Self {
        let channels = channels.max(1) as usize;
        let lookahead = (sample_rate as u64 * LOOKAHEAD_MS as u64 / 1000).max(2);
        let attack = 1.0 - (-6.0 / (lookahead - 1) as f32).exp();
        let release = 1.0 - (-1000.0 / (RELEASE_MS * sample_rate.max(1) as f32)).exp();
        Self {
            on,
            channels,
            delay: vec![0.0; lookahead as usize * channels],
            at: 0,
            peaks: VecDeque::new(),
            frame: 0,
            lookahead,
            peak: 0.0,
            idle: false,
            gain: 1.0,
            attack,
            release,
        }
    }

    pub fn process(&mut self, s: f32, channel: usize) -> f32 {
        if channel == 0 && self.idle && self.on.load(Ordering::Relaxed) {
            self.rebuild_peaks();
        }
        let out = std::mem::replace(&mut self.delay[self.at], s);
        self.at = (self.at + 1) % self.delay.len();
        if !self.idle {
            self.peak = self.peak.max(s.abs());
        }
        if channel + 1 >= self.channels {
            self.end_frame();
        }
        (out * self.gain).clamp(-1.0, 1.0)
    }

    fn end_frame(&mut self) {
        if self.idle {
            self.frame += 1;
            return;
        }
        let peak = std::mem::take(&mut self.peak);
        self.push_peak(self.frame, peak);
        while self
            .peaks
            .front()
            .is_some_and(|&(f, _)| f + self.lookahead <= self.frame)
        {
            self.peaks.pop_front();
        }
        self.frame += 1;
        let active = self.on.load(Ordering::Relaxed);
        let loudest = self.peaks.front().map_or(0.0, |&(_, p)| p);
        let want = if active && loudest > CEILING {
            CEILING / loudest
        } else {
            1.0
        };
        let k = if want < self.gain {
            self.attack
        } else {
            self.release
        };
        let next = self.gain + (want - self.gain) * k;
        self.gain = if want == 1.0 && next == self.gain {
            1.0
        } else {
            next
        };
        if !active && self.gain == 1.0 {
            self.idle = true;
            self.peaks.clear();
        }
    }

    fn push_peak(&mut self, frame: u64, peak: f32) {
        while self.peaks.back().is_some_and(|&(_, p)| p <= peak) {
            self.peaks.pop_back();
        }
        self.peaks.push_back((frame, peak));
    }

    fn rebuild_peaks(&mut self) {
        self.idle = false;
        self.peaks.clear();
        let len = self.delay.len();
        for k in 0..self.lookahead {
            let Some(frame) = (self.frame + k).checked_sub(self.lookahead) else {
                continue;
            };
            let start = self.at + k as usize * self.channels;
            let peak = (0..self.channels)
                .map(|c| self.delay[(start + c) % len].abs())
                .fold(0.0, f32::max);
            self.push_peak(frame, peak);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn holds_hot_peaks_under_ceiling() {
        let mut lim = Limiter::new(Arc::new(AtomicBool::new(true)), 48_000, 2);
        let mut max = 0.0f32;
        for i in 0..24_000 {
            let s = 2.0 * (i as f32 * 2.0 * std::f32::consts::PI * 440.0 / 48_000.0).sin();
            let l = lim.process(s, 0);
            let r = lim.process(s, 1);
            max = max.max(l.abs()).max(r.abs());
        }
        assert!(max <= CEILING * 1.02, "peak {max}");
    }
}

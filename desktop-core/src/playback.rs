//! Shared playback controller, queue snapshot, and broadcast/watch channels for desktop frontends.

use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tokio::sync::{broadcast, watch};

/// Repeat mode shared across playback controllers, SMTC, HaloIsland IPC, and UI editions.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Repeat {
    #[default]
    Off,
    All,
    One,
}

impl Repeat {
    pub fn next(self) -> Self {
        match self {
            Self::Off => Self::All,
            Self::All => Self::One,
            Self::One => Self::Off,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Off => "off",
            Self::All => "all",
            Self::One => "one",
        }
    }
}

/// UI-agnostic track summary carried in playback snapshots and queue broadcasts.
#[derive(Clone, Debug, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
    pub artwork_url: Option<String>,
}

/// Immutable snapshot observed via `tokio::sync::watch` by Lite (`egui`) and Full (`Tauri`) UIs.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackSnapshot {
    pub queue: Vec<PlaybackTrack>,
    pub current_index: Option<usize>,
    pub playing: bool,
    pub position_ms: u64,
    pub duration_ms: u64,
    pub volume: f32,
    pub muted: bool,
    pub shuffle: bool,
    pub repeat: Repeat,
    pub liked: bool,
}

impl Default for PlaybackSnapshot {
    fn default() -> Self {
        Self {
            queue: Vec::new(),
            current_index: None,
            playing: false,
            position_ms: 0,
            duration_ms: 0,
            volume: 1.0,
            muted: false,
            shuffle: false,
            repeat: Repeat::Off,
            liked: false,
        }
    }
}

impl PlaybackSnapshot {
    pub fn current(&self) -> Option<&PlaybackTrack> {
        self.current_index.and_then(|i| self.queue.get(i))
    }
}

/// Discrete playback events pushed on the broadcast bus.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum PlaybackEvent {
    TrackChanged {
        track: Option<PlaybackTrack>,
        index: Option<usize>,
    },
    PlayingChanged {
        playing: bool,
    },
    PositionChanged {
        position_ms: u64,
        duration_ms: u64,
    },
    QueueChanged {
        len: usize,
        current_index: Option<usize>,
    },
    ModeChanged {
        shuffle: bool,
        repeat: Repeat,
    },
    VolumeChanged {
        volume: f32,
        muted: bool,
    },
    LikedChanged {
        track_id: String,
        liked: bool,
    },
}

/// Thread-safe playback & queue state hub with `watch` snapshot + `broadcast` event bus.
#[derive(Clone)]
pub struct PlaybackController {
    inner: Arc<Mutex<PlaybackSnapshot>>,
    watch_tx: watch::Sender<PlaybackSnapshot>,
    events_tx: broadcast::Sender<PlaybackEvent>,
}

impl Default for PlaybackController {
    fn default() -> Self {
        Self::new()
    }
}

impl PlaybackController {
    pub fn new() -> Self {
        let initial = PlaybackSnapshot::default();
        let (watch_tx, _) = watch::channel(initial.clone());
        let (events_tx, _) = broadcast::channel(128);
        Self {
            inner: Arc::new(Mutex::new(initial)),
            watch_tx,
            events_tx,
        }
    }

    pub fn snapshot(&self) -> PlaybackSnapshot {
        self.inner.lock().map(|g| g.clone()).unwrap_or_default()
    }

    pub fn subscribe_state(&self) -> watch::Receiver<PlaybackSnapshot> {
        self.watch_tx.subscribe()
    }

    pub fn subscribe_events(&self) -> broadcast::Receiver<PlaybackEvent> {
        self.events_tx.subscribe()
    }

    pub fn set_queue(&self, queue: Vec<PlaybackTrack>, current_index: Option<usize>) {
        let mut guard = self.inner.lock().unwrap();
        let clamped = current_index.filter(|&i| i < queue.len());
        guard.queue = queue;
        guard.current_index = clamped;
        guard.duration_ms = guard.current().map_or(0, |t| t.duration_ms);
        guard.position_ms = 0;
        let snap = guard.clone();
        drop(guard);
        let _ = self.watch_tx.send(snap.clone());
        let _ = self.events_tx.send(PlaybackEvent::QueueChanged {
            len: snap.queue.len(),
            current_index: snap.current_index,
        });
        let _ = self.events_tx.send(PlaybackEvent::TrackChanged {
            track: snap.current().cloned(),
            index: snap.current_index,
        });
    }

    pub fn set_playing(&self, playing: bool) {
        let mut guard = self.inner.lock().unwrap();
        if guard.playing == playing {
            return;
        }
        guard.playing = playing;
        let snap = guard.clone();
        drop(guard);
        let _ = self.watch_tx.send(snap);
        let _ = self.events_tx.send(PlaybackEvent::PlayingChanged { playing });
    }

    pub fn set_position(&self, position_ms: u64, duration_ms: u64) {
        let mut guard = self.inner.lock().unwrap();
        guard.position_ms = position_ms;
        if duration_ms > 0 {
            guard.duration_ms = duration_ms;
        }
        let snap = guard.clone();
        drop(guard);
        let _ = self.watch_tx.send(snap.clone());
        let _ = self.events_tx.send(PlaybackEvent::PositionChanged {
            position_ms: snap.position_ms,
            duration_ms: snap.duration_ms,
        });
    }

    pub fn set_mode(&self, shuffle: bool, repeat: Repeat) {
        let mut guard = self.inner.lock().unwrap();
        if guard.shuffle == shuffle && guard.repeat == repeat {
            return;
        }
        guard.shuffle = shuffle;
        guard.repeat = repeat;
        let snap = guard.clone();
        drop(guard);
        let _ = self.watch_tx.send(snap);
        let _ = self.events_tx.send(PlaybackEvent::ModeChanged { shuffle, repeat });
    }

    pub fn set_volume(&self, volume: f32, muted: bool) {
        let mut guard = self.inner.lock().unwrap();
        let clamped = volume.clamp(0.0, 1.0);
        if (guard.volume - clamped).abs() < 1e-4 && guard.muted == muted {
            return;
        }
        guard.volume = clamped;
        guard.muted = muted;
        let snap = guard.clone();
        drop(guard);
        let _ = self.watch_tx.send(snap);
        let _ = self.events_tx.send(PlaybackEvent::VolumeChanged {
            volume: clamped,
            muted,
        });
    }

    pub fn set_liked(&self, liked: bool) {
        let mut guard = self.inner.lock().unwrap();
        if guard.liked == liked {
            return;
        }
        guard.liked = liked;
        let track_id = guard.current().map(|t| t.id.clone()).unwrap_or_default();
        let snap = guard.clone();
        drop(guard);
        let _ = self.watch_tx.send(snap);
        let _ = self.events_tx.send(PlaybackEvent::LikedChanged { track_id, liked });
    }

    pub fn next_index(&self) -> Option<usize> {
        let guard = self.inner.lock().unwrap();
        let len = guard.queue.len();
        if len == 0 {
            return None;
        }
        let cur = guard.current_index?;
        match guard.repeat {
            Repeat::One => Some(cur),
            Repeat::All => Some((cur + 1) % len),
            Repeat::Off => (cur + 1 < len).then_some(cur + 1),
        }
    }

    pub fn prev_index(&self) -> Option<usize> {
        let guard = self.inner.lock().unwrap();
        let len = guard.queue.len();
        if len == 0 {
            return None;
        }
        let cur = guard.current_index?;
        if cur > 0 {
            Some(cur - 1)
        } else if guard.repeat == Repeat::All {
            Some(len - 1)
        } else {
            Some(0)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track(id: &str) -> PlaybackTrack {
        PlaybackTrack {
            id: id.into(),
            title: format!("Title {id}"),
            artist: "Artist".into(),
            album: "Album".into(),
            duration_ms: 180_000,
            artwork_url: None,
        }
    }

    #[test]
    fn repeat_cycles_cleanly() {
        assert_eq!(Repeat::Off.next(), Repeat::All);
        assert_eq!(Repeat::All.next(), Repeat::One);
        assert_eq!(Repeat::One.next(), Repeat::Off);
    }

    #[test]
    fn controller_broadcasts_and_updates_watch_snapshot() {
        let ctrl = PlaybackController::new();
        let state_rx = ctrl.subscribe_state();
        let mut event_rx = ctrl.subscribe_events();

        ctrl.set_queue(vec![track("a"), track("b")], Some(0));
        ctrl.set_playing(true);
        ctrl.set_mode(true, Repeat::All);
        ctrl.set_volume(0.65, false);

        let snap = state_rx.borrow().clone();
        assert_eq!(snap.queue.len(), 2);
        assert_eq!(snap.current().map(|t| t.id.as_str()), Some("a"));
        assert!(snap.playing);
        assert!(snap.shuffle);
        assert_eq!(snap.repeat, Repeat::All);
        assert!((snap.volume - 0.65).abs() < 1e-4);
        assert_eq!(ctrl.next_index(), Some(1));
        assert_eq!(ctrl.prev_index(), Some(1));

        let mut received = Vec::new();
        while let Ok(ev) = event_rx.try_recv() {
            received.push(ev);
        }
        assert!(received.iter().any(|e| matches!(e, PlaybackEvent::PlayingChanged { playing: true })));
        assert!(received.iter().any(|e| matches!(e, PlaybackEvent::ModeChanged { shuffle: true, repeat: Repeat::All })));
    }
}

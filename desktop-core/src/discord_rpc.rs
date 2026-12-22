//! Discord Rich Presence: "Listening to <song>" with cover art and a progress bar, laid
//! out as the listener sets it in Settings › Connections.
//!
//! A worker thread owns the IPC pipe so a missing or restarting Discord never blocks the
//! UI. The UI sends the wanted state whenever it changes; the worker coalesces bursts
//! (Discord rate-limits activity updates) and reconnects every 15 s while Discord is
//! closed.

use std::sync::Arc;
use std::sync::atomic::{AtomicU8, Ordering};
use std::time::{Duration, Instant};

use crossbeam_channel::{Receiver, RecvTimeoutError, Sender};
use discord_rich_presence::activity::{Activity, ActivityType, Assets, Button, StatusDisplayType, Timestamps};
use discord_rich_presence::{DiscordIpc, DiscordIpcClient};
use serde::{Deserialize, Serialize};

/// Live connection state of the background Discord IPC worker.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DiscordStatus {
    Disabled,
    Waiting,
    Connected,
}

impl DiscordStatus {
    fn to_u8(self) -> u8 {
        match self {
            Self::Disabled => 0,
            Self::Waiting => 1,
            Self::Connected => 2,
        }
    }

    fn from_u8(v: u8) -> Self {
        match v {
            2 => Self::Connected,
            1 => Self::Waiting,
            _ => Self::Disabled,
        }
    }
}

/// VelunaMusic badge URL (short enough for Discord's 256-char asset limit).
pub const VELUNA_ICON_URL: &str = "https://veluna.siloneedsleep.xyz/icon.png";
pub const VELUNA_HOME_URL: &str = "https://veluna.siloneedsleep.xyz";

/// Application ID from the Discord Developer Portal. Its name is what Discord shows
/// as "Listening to <name>" in the profile card.
const CLIENT_ID: &str = "1521756469433991299";

/// That application's name, unless the listener gives another.
pub const APP_NAME: &str = "Youtube Music";

/// ytm-rs's icon, from its website: the example song's artwork in Settings' preview.
pub const ICON: &str = "https://grapedjuice.github.io/ytm-rs/icon-192.png";

pub fn badge_url_for(id: &str) -> String {
    let key = if id.is_empty() { "classic" } else { id };
    format!("https://grapedjuice.github.io/ytm-rs/badge/{key}.png")
}

const RETRY: Duration = Duration::from_secs(15);

/// What a line of the card shows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Show {
    Title,
    Artist,
    Album,
    Nothing,
}

impl Show {
    pub const ALL: [Self; 4] = [Self::Title, Self::Artist, Self::Album, Self::Nothing];

    pub fn label(self) -> &'static str {
        match self {
            Self::Title => crate::tr!("discord-song-title"),
            Self::Artist => crate::tr!("ui-artist"),
            Self::Album => crate::tr!("ui-album"),
            Self::Nothing => crate::tr!("ui-none"),
        }
    }
}

/// What the member list shows after "Listening to".
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Status {
    Name,
    #[default]
    Line1,
    Line2,
    /// Lines 1 and 2 together. Discord's member list has room for one field, so they
    /// are sent as "Line 1 - Line 2".
    Both,
}

impl Status {
    pub const ALL: [Self; 4] = [Self::Name, Self::Line1, Self::Line2, Self::Both];
}

/// What the small picture on the artwork's corner shows.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum BadgeShows {
    #[default]
    Nothing,
    Artist,
    /// The icon picked in Settings › Appearance › App icon.
    AppIcon,
}

impl BadgeShows {
    pub const ALL: [Self; 3] = [Self::Nothing, Self::Artist, Self::AppIcon];

    pub fn label(self) -> &'static str {
        match self {
            Self::Nothing => crate::tr!("ui-none"),
            Self::Artist => crate::tr!("discord-artist-photo"),
            Self::AppIcon => crate::tr!("settings-app-icon"),
        }
    }
}

/// Also reads the on/off switch it was before, which showed the app's icon.
impl<'de> Deserialize<'de> for BadgeShows {
    fn deserialize<D: serde::Deserializer<'de>>(d: D) -> Result<Self, D::Error> {
        #[derive(Deserialize)]
        #[serde(untagged)]
        enum Saved {
            Switch(bool),
            Kind(String),
        }
        Ok(match Saved::deserialize(d)? {
            Saved::Switch(on) => if on { Self::AppIcon } else { Self::Nothing },
            Saved::Kind(k) => match k.as_str() {
                "artist" => Self::Artist,
                "app_icon" => Self::AppIcon,
                _ => Self::Nothing,
            },
        })
    }
}

/// A YouTube Music page a button or the artwork opens.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Page {
    None,
    Song,
    Artist,
    Album,
    /// The Listen together room, while there is one.
    Jam,
}

impl Page {
    pub const ALL: [Self; 5] = [Self::None, Self::Song, Self::Artist, Self::Album, Self::Jam];

    pub fn label(self) -> &'static str {
        match self {
            Self::None => crate::tr!("ui-none"),
            Self::Song => crate::tr!("ui-song"),
            Self::Artist => crate::tr!("ui-artist"),
            Self::Album => crate::tr!("ui-album"),
            Self::Jam => crate::tr!("nav-listen-together"),
        }
    }

    fn button(self) -> &'static str {
        match self {
            Self::None => "",
            Self::Song => crate::tr!("discord-listen-on-youtube"),
            Self::Artist => crate::tr!("discord-view-artist"),
            Self::Album => crate::tr!("discord-view-album"),
            Self::Jam => crate::tr!("nav-listen-together"),
        }
    }
}

/// How the card looks: Settings › Connections › Discord.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Prefs {
    pub when_paused: bool,
    pub hide_details: bool,
    /// Replaces [`APP_NAME`]; empty keeps it.
    pub app_name: String,
    pub status: Status,
    pub lines: [Show; 3],
    pub art: bool,
    pub badge: BadgeShows,
    pub progress: bool,
    /// Lines 1 and 2 open what they show.
    pub links: [bool; 2],
    pub art_link: bool,
    /// The buttons below the card, which only others see.
    pub show_buttons: bool,
    pub buttons: [Page; 2],
}

impl Default for Prefs {
    fn default() -> Self {
        Self {
            when_paused: false,
            hide_details: false,
            app_name: String::new(),
            status: Status::Line1,
            lines: [Show::Title, Show::Artist, Show::Album],
            art: true,
            badge: BadgeShows::Nothing,
            progress: true,
            links: [true, false],
            art_link: false,
            show_buttons: true,
            buttons: [Page::Song, Page::None],
        }
    }
}

/// The song as Discord gets to know it.
#[derive(Clone, Debug, PartialEq)]
pub struct Presence {
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub artist_id: Option<String>,
    pub album: Option<String>,
    pub album_id: Option<String>,
    pub art: Option<String>,
    /// The artist's picture, for the badge on the artwork.
    pub artist_pic: Option<Badge>,
    /// The app icon picked in Settings (`appicon`), for the badge.
    pub app_icon: &'static str,
    /// Unix ms when the song (virtually) started, so Discord draws elapsed time.
    pub start_ms: i64,
    pub end_ms: Option<i64>,
    pub paused: bool,
    /// The share link of the Listen together room we're in.
    pub jam: Option<String>,
}

impl Presence {
    fn url(&self, page: Page) -> Option<String> {
        match page {
            Page::None => None,
            Page::Song => Some(format!("https://music.youtube.com/watch?v={}", self.video_id)),
            Page::Artist => self.artist_id.as_ref().map(|id| format!("https://music.youtube.com/channel/{id}")),
            Page::Album => self.album_id.as_ref().map(|id| format!("https://music.youtube.com/browse/{id}")),
            Page::Jam => self.jam.clone(),
        }
    }

    /// What a line shows, and the page it opens when it's a link.
    fn line(&self, show: Show, link: bool) -> Option<Line> {
        let (text, page) = match show {
            Show::Title => (Some(&self.title), Page::Song),
            Show::Artist => (Some(&self.artist), Page::Artist),
            Show::Album => (self.album.as_ref(), Page::Album),
            Show::Nothing => (None, Page::None),
        };
        let text = text.filter(|t| !t.trim().is_empty())?.clone();
        Some(Line { text, url: link.then(|| self.url(page)).flatten() })
    }
}

/// A small picture, and the name it shows when hovered.
#[derive(Clone, Debug, PartialEq)]
pub struct Badge {
    pub name: String,
    pub url: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub text: String,
    pub url: Option<String>,
}

/// The card as Discord draws it, from a song and the listener's settings. Settings'
/// preview draws the same thing.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Card {
    pub name: Option<String>,
    pub status: Status,
    /// The third is the artwork's hover text, so it needs the artwork.
    pub lines: [Option<Line>; 3],
    pub art: Option<String>,
    pub art_url: Option<String>,
    /// The small picture in the artwork's corner.
    pub badge: Option<Badge>,
    /// Start and end, Unix ms.
    pub times: Option<(i64, Option<i64>)>,
    pub buttons: Vec<(&'static str, String)>,
    /// Additional owned button labels/URLs (used by VelunaMusic Full Edition).
    pub extra_buttons: Vec<(String, String)>,
}

impl Card {
    pub fn new(p: &Presence, prefs: &Prefs) -> Self {
        let name = Some(prefs.app_name.trim()).filter(|n| !n.is_empty()).map(str::to_owned);
        if prefs.hide_details {
            return Self { name, status: Status::Name, ..Default::default() };
        }
        // Discord drops artwork with a longer address.
        let art = p.art.clone().filter(|u| prefs.art && u.len() <= 256);
        let mut lines = [
            p.line(prefs.lines[0], prefs.links[0]),
            p.line(prefs.lines[1], prefs.links[1]),
            art.as_ref().and_then(|_| p.line(prefs.lines[2], false)),
        ];
        // A status line with nothing on it falls back to the app's name, as Discord does.
        let status = match prefs.status {
            Status::Line1 if lines[0].is_none() => Status::Name,
            Status::Line2 if lines[1].is_none() => Status::Name,
            Status::Both => match (lines[0].is_some(), lines[1].is_some()) {
                (true, true) => Status::Both,
                (true, false) => Status::Line1,
                (false, true) => Status::Line2,
                (false, false) => Status::Name,
            },
            s => s,
        };
        // Discord's member list shows one field, so Both puts the two lines in the first.
        if status == Status::Both {
            let [first, second, _] = &mut lines;
            if let (Some(first), Some(second)) = (first, second) {
                first.text = format!("{} - {}", first.text, second.text);
            }
        }
        let art_url = art.as_ref().filter(|_| prefs.art_link).and_then(|_| p.url(Page::Album).or_else(|| p.url(Page::Song)));
        let badge = match prefs.badge {
            BadgeShows::Nothing => None,
            BadgeShows::Artist => p.artist_pic.clone(),
            BadgeShows::AppIcon => Some(Badge { name: name.clone().unwrap_or_else(|| APP_NAME.to_owned()), url: badge_url_for(p.app_icon) }),
        }
        .filter(|b| art.is_some() && b.url.len() <= 256);
        let mut buttons: Vec<(&'static str, String)> = Vec::new();
        for page in prefs.buttons.into_iter().filter(|_| prefs.show_buttons) {
            if let Some(url) = p.url(page).filter(|u| buttons.iter().all(|(_, b)| b != u)) {
                buttons.push((page.button(), url));
            }
        }
        Self {
            name,
            status,
            lines,
            badge,
            art,
            art_url,
            times: (prefs.progress && !p.paused).then_some((p.start_ms, p.end_ms)),
            buttons,
            extra_buttons: Vec::new(),
        }
    }

    /// Build a flagship VelunaMusic "Listening to VelunaMusic" card with optional
    /// paused indicator and two action buttons.
    #[allow(clippy::too_many_arguments)]
    pub fn for_veluna(
        video_id: &str,
        title: &str,
        artist: &str,
        album: Option<&str>,
        art: Option<&str>,
        start_ms: i64,
        end_ms: Option<i64>,
        paused: bool,
        show_buttons: bool,
    ) -> Self {
        let song_url = format!("https://music.youtube.com/watch?v={video_id}");
        let state_text = match album.map(str::trim).filter(|a| !a.is_empty()) {
            Some(alb) if !artist.trim().is_empty() => format!("{artist} — {alb}"),
            _ if !artist.trim().is_empty() => format!("by {artist}"),
            _ => "VelunaMusic".to_string(),
        };
        let art_clean = art
            .map(str::trim)
            .filter(|u| u.starts_with("https://") && u.len() <= 256)
            .map(str::to_owned);
        let large_text = album
            .map(str::trim)
            .filter(|a| !a.is_empty())
            .unwrap_or("VelunaMusic")
            .to_string();
        let badge = Some(Badge {
            name: if paused { "Paused".to_string() } else { "Playing on VelunaMusic".to_string() },
            url: VELUNA_ICON_URL.to_string(),
        });
        let extra_buttons = if show_buttons {
            vec![
                ("Listen on YouTube Music".to_string(), song_url.clone()),
                ("Get VelunaMusic".to_string(), VELUNA_HOME_URL.to_string()),
            ]
        } else {
            Vec::new()
        };
        Self {
            name: Some("VelunaMusic".to_string()),
            status: Status::Line1,
            lines: [
                Some(Line { text: title.to_string(), url: Some(song_url.clone()) }),
                Some(Line { text: state_text, url: None }),
                Some(Line { text: large_text, url: None }),
            ],
            art: art_clean,
            art_url: Some(song_url),
            badge,
            times: (!paused).then_some((start_ms, end_ms)),
            buttons: Vec::new(),
            extra_buttons,
        }
    }

    pub fn name(&self) -> &str {
        self.name.as_deref().unwrap_or(APP_NAME)
    }

    /// Whether Discord already shows `other`. The clock moves on while a song plays, so
    /// only a jump of 2 s or more is a real seek.
    pub fn same(&self, other: &Self) -> bool {
        let Self { name, status, lines, art, art_url, badge, times, buttons, extra_buttons } = self;
        let near = |a: i64, b: i64| (a - b).abs() < 2000;
        let near_end = |a: Option<i64>, b: Option<i64>| match (a, b) {
            (Some(a), Some(b)) => near(a, b),
            (a, b) => a.is_none() && b.is_none(),
        };
        let times = match (*times, other.times) {
            (Some((a, x)), Some((b, y))) => near(a, b) && near_end(x, y),
            (a, b) => a.is_none() && b.is_none(),
        };
        times
            && *name == other.name
            && *status == other.status
            && *lines == other.lines
            && *art == other.art
            && *art_url == other.art_url
            && *badge == other.badge
            && *buttons == other.buttons
            && *extra_buttons == other.extra_buttons
    }

    /// The member list's "Listening to …": the line picked in Settings, or both lines
    /// together. Discord shows one field there, so this is exactly what it gets.
    pub fn status_text(&self) -> &str {
        let line = |i: usize| self.lines[i].as_ref().map(|l| l.text.as_str());
        match self.status {
            Status::Name => None,
            Status::Line1 | Status::Both => line(0),
            Status::Line2 => line(1),
        }
        .unwrap_or(self.name())
    }
}

enum DiscordCmd {
    Set(Option<Card>),
    SetAppId(String),
    SetEnabled(bool),
}

pub struct Discord {
    tx: Sender<DiscordCmd>,
    status: Arc<AtomicU8>,
}

impl Discord {
    pub fn spawn() -> Option<Self> {
        Self::spawn_with_config(None, true)
    }

    pub fn spawn_with_config(custom_app_id: Option<String>, enabled: bool) -> Option<Self> {
        let id = resolve_client_id(custom_app_id.as_deref());
        let (tx, rx) = crossbeam_channel::unbounded();
        let initial = if enabled { DiscordStatus::Waiting } else { DiscordStatus::Disabled };
        let status = Arc::new(AtomicU8::new(initial.to_u8()));
        let status_bg = Arc::clone(&status);
        std::thread::Builder::new()
            .name("discord".into())
            .spawn(move || run(id, enabled, rx, status_bg))
            .ok()?;
        Some(Self { tx, status })
    }

    /// `None` clears the status (paused / stopped).
    pub fn set(&self, card: Option<Card>) {
        let _ = self.tx.send(DiscordCmd::Set(card));
    }

    /// Reconfigure the Discord Application ID live (empty/None reverts to default).
    pub fn set_app_id(&self, custom_app_id: Option<String>) {
        let _ = self.tx.send(DiscordCmd::SetAppId(resolve_client_id(custom_app_id.as_deref())));
    }

    /// Enable or disable Discord IPC connection cleanly.
    pub fn set_enabled(&self, enabled: bool) {
        let _ = self.tx.send(DiscordCmd::SetEnabled(enabled));
    }

    /// Current live connection status for UI badges.
    pub fn status(&self) -> DiscordStatus {
        DiscordStatus::from_u8(self.status.load(Ordering::Relaxed))
    }
}

fn resolve_client_id(custom: Option<&str>) -> String {
    if let Some(c) = custom.map(str::trim).filter(|s| !s.is_empty() && s.chars().all(|ch| ch.is_ascii_digit())) {
        return c.to_owned();
    }
    std::env::var("YTM_DISCORD_ID")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| CLIENT_ID.to_owned())
}

fn run(mut id: String, mut enabled: bool, rx: Receiver<DiscordCmd>, status: Arc<AtomicU8>) {
    let mut client: Option<DiscordIpcClient> = None;
    let mut want: Option<Card> = None;
    let mut dirty = false;
    let mut next_try = Instant::now();
    loop {
        let wait = if !enabled {
            Duration::from_secs(30)
        } else if client.is_none() {
            Duration::from_secs(5)
        } else {
            RETRY
        };
        match rx.recv_timeout(wait) {
            Ok(cmd) => {
                // Let a burst (skip, skip, seek) settle, then apply commands in order.
                let mut batch = vec![cmd];
                if matches!(batch[0], DiscordCmd::Set(_)) {
                    std::thread::sleep(Duration::from_millis(250));
                }
                batch.extend(rx.try_iter());
                for item in batch {
                    match item {
                        DiscordCmd::Set(card) => {
                            want = card;
                            dirty = true;
                        }
                        DiscordCmd::SetAppId(new_id) => {
                            if new_id != id {
                                id = new_id;
                                if let Some(mut c) = client.take() {
                                    let _ = c.clear_activity();
                                    let _ = c.close();
                                }
                                if enabled {
                                    status.store(DiscordStatus::Waiting.to_u8(), Ordering::Relaxed);
                                    next_try = Instant::now();
                                    dirty = true;
                                }
                            }
                        }
                        DiscordCmd::SetEnabled(on) => {
                            if enabled != on {
                                enabled = on;
                                if !enabled {
                                    if let Some(mut c) = client.take() {
                                        let _ = c.clear_activity();
                                        let _ = c.close();
                                    }
                                    status.store(DiscordStatus::Disabled.to_u8(), Ordering::Relaxed);
                                    dirty = false;
                                } else {
                                    status.store(DiscordStatus::Waiting.to_u8(), Ordering::Relaxed);
                                    next_try = Instant::now();
                                    dirty = true;
                                }
                            }
                        }
                    }
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
        if !enabled {
            status.store(DiscordStatus::Disabled.to_u8(), Ordering::Relaxed);
            continue;
        }
        if client.is_none() {
            status.store(DiscordStatus::Waiting.to_u8(), Ordering::Relaxed);
            if Instant::now() < next_try {
                continue;
            }
            let mut c = DiscordIpcClient::new(&id);
            match c.connect() {
                Ok(()) => {
                    log::info!("discord: connected (app_id={id})");
                    status.store(DiscordStatus::Connected.to_u8(), Ordering::Relaxed);
                    client = Some(c);
                    if want.is_some() {
                        dirty = true;
                    }
                }
                Err(_) => {
                    next_try = Instant::now() + Duration::from_secs(10);
                    continue;
                }
            }
        }
        if !dirty {
            continue;
        }
        let c = client.as_mut().expect("connected above");
        let res = match &want {
            Some(card) => c.set_activity(activity(card)),
            None => c.clear_activity(),
        };
        // Read Discord's reply: it reports rejected payloads there, and leaving
        // replies unread would fill the pipe over a long session.
        let res = res.and_then(|()| c.recv());
        match res {
            Ok((_, reply)) => {
                if reply["evt"] == "ERROR" {
                    log::warn!("discord rejected activity: {}", reply["data"]);
                } else {
                    log::debug!("discord: activity set: {}", reply["data"]);
                }
                status.store(DiscordStatus::Connected.to_u8(), Ordering::Relaxed);
                dirty = false;
            }
            Err(e) => {
                log::warn!("discord: {e}; reconnecting");
                let _ = c.close();
                client = None;
                status.store(DiscordStatus::Waiting.to_u8(), Ordering::Relaxed);
                next_try = Instant::now() + Duration::from_secs(10);
            }
        }
    }
    if let Some(mut c) = client {
        let _ = c.clear_activity();
        let _ = c.close();
    }
}

fn activity(c: &Card) -> Activity<'_> {
    let mut a = Activity::new().activity_type(ActivityType::Listening).status_display_type(match c.status {
        Status::Name => StatusDisplayType::Name,
        Status::Line1 | Status::Both => StatusDisplayType::Details,
        Status::Line2 => StatusDisplayType::State,
    });
    if let Some(name) = &c.name {
        a = a.name(field(name));
    }
    if let Some(l) = &c.lines[0] {
        a = a.details(field(&l.text));
        if let Some(u) = &l.url {
            a = a.details_url(u.as_str());
        }
    }
    if let Some(l) = &c.lines[1] {
        a = a.state(field(&l.text));
        if let Some(u) = &l.url {
            a = a.state_url(u.as_str());
        }
    }
    if let Some(art) = &c.art {
        let mut assets = Assets::new().large_image(art.as_str());
        if let Some(l) = &c.lines[2] {
            assets = assets.large_text(field(&l.text));
        }
        if let Some(u) = &c.art_url {
            assets = assets.large_url(u.as_str());
        }
        if let Some(b) = &c.badge {
            assets = assets.small_image(b.url.as_str()).small_text(field(&b.name));
        }
        a = a.assets(assets);
    } else if let Some(b) = &c.badge {
        a = a.assets(Assets::new().large_image(b.url.as_str()).large_text(field(&b.name)));
    }
    if let Some((start, end)) = c.times {
        let mut ts = Timestamps::new().start(start);
        if let Some(end) = end {
            ts = ts.end(end);
        }
        a = a.timestamps(ts);
    }
    let mut btns: Vec<Button<'_>> = c
        .buttons
        .iter()
        .map(|(label, url)| Button::new(*label, url.as_str()))
        .collect();
    for (label, url) in &c.extra_buttons {
        if btns.len() >= 2 {
            break;
        }
        btns.push(Button::new(label.as_str(), url.as_str()));
    }
    if !btns.is_empty() {
        a = a.buttons(btns);
    }
    a
}

/// Discord rejects text fields shorter than 2 or longer than 128 characters.
fn field(s: &str) -> String {
    let mut out: String = s.chars().take(128).collect();
    while out.chars().count() < 2 {
        out.push('\u{2800}');
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn song() -> Presence {
        Presence {
            video_id: "v1".into(),
            title: "Believer".into(),
            artist: "Imagine Dragons".into(),
            artist_id: Some("UC1".into()),
            album: Some("Evolve".into()),
            album_id: None,
            art: Some("https://img/1".into()),
            artist_pic: Some(Badge { name: "Imagine Dragons".into(), url: "https://img/a".into() }),
            app_icon: "vinyl",
            start_ms: 1000,
            end_ms: Some(200_000),
            paused: false,
            jam: None,
        }
    }

    const SONG_URL: &str = "https://music.youtube.com/watch?v=v1";
    const ARTIST_URL: &str = "https://music.youtube.com/channel/UC1";

    #[test]
    fn defaults_keep_the_old_card() {
        let c = Card::new(&song(), &Prefs::default());
        assert_eq!(c.lines[0], Some(Line { text: "Believer".into(), url: Some(SONG_URL.into()) }));
        assert_eq!(c.lines[1], Some(Line { text: "Imagine Dragons".into(), url: None }));
        assert_eq!(c.lines[2].as_ref().map(|l| l.text.as_str()), Some("Evolve"));
        assert_eq!(c.times, Some((1000, Some(200_000))));
        assert_eq!(c.buttons, vec![("Listen on YouTube Music", SONG_URL.to_owned())]);
        assert_eq!(c.status_text(), "Believer");
        assert_eq!(c.name(), APP_NAME);
    }

    #[test]
    fn member_list_shows_only_the_chosen_line() {
        let prefs = Prefs { status: Status::Line2, ..Prefs::default() };
        assert_eq!(Card::new(&song(), &prefs).status_text(), "Imagine Dragons");
    }

    #[test]
    fn both_lines_go_out_as_one_field() {
        let prefs = Prefs { status: Status::Both, ..Prefs::default() };
        let c = Card::new(&song(), &prefs);
        assert_eq!(c.status, Status::Both);
        assert_eq!(c.lines[0].as_ref().map(|l| l.text.as_str()), Some("Believer - Imagine Dragons"));
        assert_eq!(c.lines[0].as_ref().and_then(|l| l.url.as_deref()), Some(SONG_URL));
        assert_eq!(c.lines[1].as_ref().map(|l| l.text.as_str()), Some("Imagine Dragons"));
        let a = serde_json::to_value(activity(&c)).unwrap();
        assert_eq!(a["details"], "Believer - Imagine Dragons");
        assert_eq!(a["state"], "Imagine Dragons");
        assert_eq!(a["status_display_type"], 2);
    }

    #[test]
    fn both_lines_fall_back_to_the_line_that_is_there() {
        let prefs = |lines: [Show; 3]| Prefs { status: Status::Both, lines, ..Prefs::default() };
        let c = Card::new(&song(), &prefs([Show::Title, Show::Nothing, Show::Album]));
        assert_eq!((c.status, c.status_text()), (Status::Line1, "Believer"));
        let c = Card::new(&song(), &prefs([Show::Nothing, Show::Artist, Show::Album]));
        assert_eq!((c.status, c.status_text()), (Status::Line2, "Imagine Dragons"));
        let c = Card::new(&song(), &prefs([Show::Nothing, Show::Nothing, Show::Album]));
        assert_eq!((c.status, c.status_text()), (Status::Name, APP_NAME));
    }

    #[test]
    fn both_lines_fit_discords_limit() {
        let long = "x".repeat(100);
        let p = Presence { title: long.clone(), artist: long, ..song() };
        let prefs = Prefs { status: Status::Both, ..Prefs::default() };
        let a = serde_json::to_value(activity(&Card::new(&p, &prefs))).unwrap();
        assert_eq!(a["details"].as_str().unwrap().chars().count(), 128);
    }

    #[test]
    fn both_lines_setting_is_saved() {
        let prefs = Prefs { status: Status::Both, ..Prefs::default() };
        let json = serde_json::to_string(&prefs).unwrap();
        assert!(json.contains(r#""status":"both""#), "{json}");
        assert_eq!(serde_json::from_str::<Prefs>(&json).unwrap(), prefs);
    }

    #[test]
    fn hidden_details_leave_only_the_name() {
        let prefs = Prefs { hide_details: true, app_name: " Music ".into(), ..Prefs::default() };
        let c = Card::new(&song(), &prefs);
        assert_eq!(c, Card { name: Some("Music".into()), status: Status::Name, ..Default::default() });
        assert_eq!(c.status_text(), "Music");
    }

    #[test]
    fn line_three_and_badge_need_the_art() {
        let prefs = Prefs { art: false, badge: BadgeShows::Artist, ..Prefs::default() };
        let c = Card::new(&song(), &prefs);
        assert!(c.lines[2].is_none() && c.badge.is_none() && c.art.is_none());
    }

    #[test]
    fn badge_is_the_artists_picture() {
        let prefs = Prefs { badge: BadgeShows::Artist, ..Prefs::default() };
        let c = Card::new(&song(), &prefs);
        let a = serde_json::to_value(activity(&c)).unwrap();
        assert_eq!(a["assets"]["small_image"], "https://img/a");
        assert_eq!(a["assets"]["small_text"], "Imagine Dragons");
        // No picture found: no badge, rather than an empty one.
        let c = Card::new(&Presence { artist_pic: None, ..song() }, &prefs);
        let a = serde_json::to_value(activity(&c)).unwrap();
        assert!(a["assets"]["small_image"].is_null() && a["assets"]["large_image"] == "https://img/1");
    }

    #[test]
    fn badge_can_be_the_picked_app_icon() {
        let prefs = Prefs { badge: BadgeShows::AppIcon, ..Prefs::default() };
        let a = serde_json::to_value(activity(&Card::new(&song(), &prefs))).unwrap();
        assert_eq!(a["assets"]["small_image"], "https://grapedjuice.github.io/ytm-rs/badge/vinyl.png");
        assert_eq!(a["assets"]["small_text"], APP_NAME);
        // Renamed, it's named that way.
        let c = Card::new(&song(), &Prefs { app_name: "Tunes".into(), ..prefs });
        assert_eq!(c.badge.unwrap().name, "Tunes");
        assert!(Card::new(&song(), &Prefs::default()).badge.is_none());
    }

    #[test]
    fn every_app_icon_has_its_badge_on_the_website() {
        for id in ["classic", "official", "smilering", "gear", "wave", "vinyl", "duet", "fluent", "kawarp", "lyrics"] {
            let url = badge_url_for(id);
            assert!(url.ends_with(&format!("/badge/{id}.png")), "{url}");
            assert!(url.len() <= 256);
        }
    }

    #[test]
    fn badge_switch_saved_before_it_had_choices_still_loads() {
        let p: Prefs = serde_json::from_str(r#"{"badge":true}"#).unwrap();
        assert_eq!(p.badge, BadgeShows::AppIcon);
        let p: Prefs = serde_json::from_str(r#"{"badge":false,"when_paused":true}"#).unwrap();
        assert_eq!((p.badge, p.when_paused), (BadgeShows::Nothing, true));
        let p: Prefs = serde_json::from_str(&serde_json::to_string(&Prefs { badge: BadgeShows::Artist, ..Prefs::default() }).unwrap()).unwrap();
        assert_eq!(p.badge, BadgeShows::Artist);
    }

    #[test]
    fn button_goes_out_within_discords_limits() {
        let a = serde_json::to_value(activity(&Card::new(&song(), &Prefs::default()))).unwrap();
        assert_eq!(a["buttons"], serde_json::json!([{ "label": "Listen on YouTube Music", "url": SONG_URL }]));
        for page in Page::ALL {
            assert!(page.button().chars().count() <= 32, "{page:?}");
        }
        // Switched off, none are sent: Discord turns down an empty list.
        let c = Card::new(&song(), &Prefs { show_buttons: false, ..Prefs::default() });
        assert!(c.buttons.is_empty());
        assert!(serde_json::to_value(activity(&c)).unwrap()["buttons"].is_null());
    }

    #[test]
    fn same_card_allows_clock_drift_not_seeks_or_edits() {
        let prefs = Prefs::default();
        let c = Card::new(&song(), &prefs);
        let at = |start_ms: i64| Card::new(&Presence { start_ms, end_ms: song().end_ms.map(|e| e + start_ms - song().start_ms), ..song() }, &prefs);
        assert!(c.same(&at(song().start_ms + 150)));
        assert!(!c.same(&at(song().start_ms + 5_000)));
        assert!(!c.same(&Card::new(&song(), &Prefs { app_name: "Mine".into(), ..Prefs::default() })));
        // Paused, the clock doesn't show.
        let paused = |start_ms: i64| Card::new(&Presence { paused: true, start_ms, ..song() }, &prefs);
        assert!(paused(0).same(&paused(60_000)));
    }

    #[test]
    fn paused_drops_the_progress_bar() {
        let c = Card::new(&Presence { paused: true, ..song() }, &Prefs::default());
        assert_eq!(c.times, None);
        assert!(Card::new(&song(), &Prefs::default()).times.is_some());
    }

    #[test]
    fn jam_button_only_in_a_room() {
        let prefs = Prefs { buttons: [Page::Jam, Page::None], ..Prefs::default() };
        assert!(Card::new(&song(), &prefs).buttons.is_empty());
        let link = "https://grapedjuice.github.io/ytm-rs/jam/?c=ABC234";
        let c = Card::new(&Presence { jam: Some(link.into()), ..song() }, &prefs);
        assert_eq!(c.buttons, vec![("Listen together", link.to_owned())]);
    }

    #[test]
    fn links_and_buttons_skip_missing_pages() {
        let prefs = Prefs {
            lines: [Show::Album, Show::Artist, Show::Title],
            links: [true, true],
            art_link: true,
            buttons: [Page::Album, Page::Artist],
            ..Prefs::default()
        };
        let c = Card::new(&song(), &prefs);
        // No album id: the album line isn't a link, and the artwork opens the song.
        assert_eq!(c.lines[0].as_ref().and_then(|l| l.url.clone()), None);
        assert_eq!(c.lines[1].as_ref().and_then(|l| l.url.as_deref()), Some(ARTIST_URL));
        assert_eq!(c.art_url.as_deref(), Some(SONG_URL));
        assert_eq!(c.buttons, vec![("View artist", ARTIST_URL.to_owned())]);
    }

    #[test]
    fn same_button_twice_shows_once() {
        let prefs = Prefs { buttons: [Page::Song, Page::Song], ..Prefs::default() };
        assert_eq!(Card::new(&song(), &prefs).buttons.len(), 1);
    }

    #[test]
    fn empty_status_line_falls_back_to_the_name() {
        let prefs = Prefs { lines: [Show::Nothing, Show::Artist, Show::Album], ..Prefs::default() };
        let c = Card::new(&song(), &prefs);
        assert_eq!((c.status, c.status_text()), (Status::Name, APP_NAME));
    }

    #[test]
    fn prefs_saved_before_a_field_existed_still_load() {
        let p: Prefs = serde_json::from_str(r#"{"when_paused":true}"#).unwrap();
        assert_eq!(p, Prefs { when_paused: true, ..Prefs::default() });
    }
}

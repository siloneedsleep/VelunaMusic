use crate::ytmusic::models::YtmError;
use regex::Regex;
use reqwest::{header, Client};
use serde_json::{json, Map, Value};
use sha1::{Digest, Sha1};
use std::collections::BTreeMap;
use std::sync::{OnceLock, RwLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const CONSENT_COOKIE: &str = "SOCS=CAISAiAD";
const WEB_REMIX_FALLBACK_VERSION: &str = "1.20261006.10.00";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum InnerTubeClientKind {
    WebRemix,
    VisionOs,
    IosProducer,
    AndroidVr,
    AndroidMusic,
    TvHtml5,
    Android,
}

impl InnerTubeClientKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            InnerTubeClientKind::WebRemix => "WEB_REMIX",
            InnerTubeClientKind::VisionOs => "VISIONOS",
            InnerTubeClientKind::IosProducer => "IOS_PRODUCER",
            InnerTubeClientKind::AndroidVr => "ANDROID_VR",
            InnerTubeClientKind::AndroidMusic => "ANDROID_MUSIC",
            InnerTubeClientKind::TvHtml5 => "TVHTML5",
            InnerTubeClientKind::Android => "ANDROID",
        }
    }

    pub fn client_version(&self) -> &'static str {
        match self {
            InnerTubeClientKind::WebRemix => WEB_REMIX_FALLBACK_VERSION,
            InnerTubeClientKind::VisionOs => "1.02",
            InnerTubeClientKind::IosProducer => "0.147.945",
            InnerTubeClientKind::AndroidVr => "1.73.21",
            InnerTubeClientKind::AndroidMusic => "7.27.52",
            InnerTubeClientKind::TvHtml5 => "7.20250312.16.00",
            InnerTubeClientKind::Android => "21.26.364",
        }
    }

    pub fn client_id(&self) -> &'static str {
        match self {
            InnerTubeClientKind::WebRemix => "67",
            InnerTubeClientKind::VisionOs => "101",
            InnerTubeClientKind::IosProducer => "92",
            InnerTubeClientKind::AndroidVr => "28",
            InnerTubeClientKind::AndroidMusic => "21",
            InnerTubeClientKind::TvHtml5 => "7",
            InnerTubeClientKind::Android => "3",
        }
    }

    pub fn api_base(&self) -> &'static str {
        match self {
            InnerTubeClientKind::WebRemix | InnerTubeClientKind::AndroidMusic => {
                "https://music.youtube.com/youtubei/v1"
            }
            InnerTubeClientKind::VisionOs
            | InnerTubeClientKind::IosProducer
            | InnerTubeClientKind::AndroidVr
            | InnerTubeClientKind::TvHtml5 => "https://www.youtube.com/youtubei/v1",
            InnerTubeClientKind::Android => "https://youtubei.googleapis.com/youtubei/v1",
        }
    }

    pub fn origin(&self) -> &'static str {
        match self {
            InnerTubeClientKind::WebRemix | InnerTubeClientKind::AndroidMusic => {
                "https://music.youtube.com"
            }
            InnerTubeClientKind::VisionOs
            | InnerTubeClientKind::IosProducer
            | InnerTubeClientKind::AndroidVr
            | InnerTubeClientKind::TvHtml5
            | InnerTubeClientKind::Android => "https://www.youtube.com",
        }
    }

    pub fn user_agent(&self) -> &'static str {
        match self {
            InnerTubeClientKind::WebRemix => {
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"
            }
            InnerTubeClientKind::VisionOs => {
                "AppleCoreMedia/1.0.0.22N581 (Apple Vision; U; CPU OS 2_6 like Mac OS X; en_us)"
            }
            InnerTubeClientKind::IosProducer => {
                "com.google.ios.youtube.creator/0.147.945 (iPhone16,2; U; CPU iOS 18_7_3 like Mac OS X;)"
            }
            InnerTubeClientKind::AndroidVr => {
                "com.google.android.apps.youtube.vr.oculus/1.73.21 (Linux; U; Android 14; en_US; Quest 3; Build/UP1A.231005.007.A1; Cronet/143.0.7445.0)"
            }
            InnerTubeClientKind::AndroidMusic => {
                "com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; en_US; Pixel 8 Pro Build/UQ1A.240205.004) gzip"
            }
            InnerTubeClientKind::TvHtml5 => {
                "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version"
            }
            InnerTubeClientKind::Android => {
                "com.google.android.youtube/21.26.364 (Linux; U; Android 15) gzip"
            }
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct CookieSession {
    cookies: BTreeMap<String, String>,
    page_id: Option<String>,
}

impl CookieSession {
    pub fn from_raw(raw: &str) -> Self {
        let mut cookies = BTreeMap::new();
        for line in raw.lines() {
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with('#') {
                if let Some(rest) = trimmed.strip_prefix("#HttpOnly_") {
                    let parts: Vec<&str> = rest.split('\t').collect();
                    if parts.len() >= 7 {
                        let k = parts[5].trim();
                        let v = parts[6].trim();
                        if !k.is_empty() && !v.is_empty() {
                            cookies.insert(k.to_string(), v.to_string());
                        }
                    }
                }
                continue;
            }
            if trimmed.contains('\t') {
                let parts: Vec<&str> = trimmed.split('\t').collect();
                if parts.len() >= 7 {
                    let k = parts[5].trim();
                    let v = parts[6].trim();
                    if !k.is_empty() && !v.is_empty() {
                        cookies.insert(k.to_string(), v.to_string());
                    }
                    continue;
                }
            }
            let cleaned = trimmed
                .strip_prefix("Cookie:")
                .or_else(|| trimmed.strip_prefix("cookie:"))
                .unwrap_or(trimmed);
            for pair in cleaned.split(';') {
                if let Some((k, v)) = pair.trim().split_once('=') {
                    let key = k.trim();
                    let val = v.trim();
                    if !key.is_empty()
                        && !val.is_empty()
                        && !matches!(
                            key.to_ascii_lowercase().as_str(),
                            "path" | "domain" | "expires" | "max-age" | "samesite"
                        )
                    {
                        cookies.insert(key.to_string(), val.to_string());
                    }
                }
            }
        }
        if !cookies.contains_key("SOCS") {
            cookies.insert("SOCS".to_string(), "CAISAiAD".to_string());
        }
        Self {
            cookies,
            page_id: None,
        }
    }

    pub fn sapisid(&self) -> Option<&str> {
        self.cookies
            .get("SAPISID")
            .or_else(|| self.cookies.get("__Secure-3PAPISID"))
            .or_else(|| self.cookies.get("__Secure-1PAPISID"))
            .map(String::as_str)
            .filter(|s| !s.is_empty())
    }

    pub fn is_authenticated(&self) -> bool {
        self.sapisid().is_some()
    }

    pub fn header_value(&self) -> String {
        if self.cookies.is_empty() {
            return CONSENT_COOKIE.to_string();
        }
        self.cookies
            .iter()
            .map(|(k, v)| format!("{k}={v}"))
            .collect::<Vec<_>>()
            .join("; ")
    }

    pub fn authorization_header(&self, origin: &str) -> Option<String> {
        let sapisid = self.sapisid()?;
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let input = format!("{ts} {sapisid} {origin}");
        let mut hasher = Sha1::new();
        hasher.update(input.as_bytes());
        let digest = hasher.finalize();
        let mut hex = String::with_capacity(40);
        for b in digest {
            use std::fmt::Write;
            let _ = write!(&mut hex, "{b:02x}");
        }
        let token = format!("{ts}_{hex}_u");
        Some(format!(
            "SAPISIDHASH {token} SAPISID1PHASH {token} SAPISID3PHASH {token}"
        ))
    }

    pub fn merge_set_cookies(&mut self, headers: &header::HeaderMap) -> bool {
        let mut changed = false;
        for val in headers.get_all(header::SET_COOKIE) {
            let Ok(raw) = val.to_str() else {
                continue;
            };
            let Some(first) = raw.split(';').next() else {
                continue;
            };
            let Some((k, v)) = first.trim().split_once('=') else {
                continue;
            };
            let key = k.trim();
            let value = v.trim();
            if key.is_empty() {
                continue;
            }
            if value.is_empty() || value.eq_ignore_ascii_case("deleted") {
                if self.cookies.remove(key).is_some() {
                    changed = true;
                }
            } else if self.cookies.get(key).map(String::as_str) != Some(value) {
                self.cookies.insert(key.to_string(), value.to_string());
                changed = true;
            }
        }
        changed
    }
}

pub fn build_sapisidhash_header(sapisid: &str, origin: &str, ts: u64) -> String {
    let input = format!("{ts} {sapisid} {origin}");
    let mut hasher = Sha1::new();
    hasher.update(input.as_bytes());
    let digest = hasher.finalize();
    let mut hex = String::with_capacity(40);
    for b in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{b:02x}");
    }
    let token = format!("{ts}_{hex}_u");
    format!("SAPISIDHASH {token} SAPISID1PHASH {token} SAPISID3PHASH {token}")
}

pub struct InnerTubeClient {
    http: Client,
    visitor_id: RwLock<Option<String>>,
    web_remix_version: RwLock<String>,
    session: RwLock<Option<CookieSession>>,
}

impl Default for InnerTubeClient {
    fn default() -> Self {
        Self::new()
    }
}

impl InnerTubeClient {
    pub fn new() -> Self {
        let http = crate::http::build_client(Duration::from_secs(20), None)
            .unwrap_or_else(|_| Client::new());
        Self {
            http,
            visitor_id: RwLock::new(None),
            web_remix_version: RwLock::new(WEB_REMIX_FALLBACK_VERSION.to_string()),
            session: RwLock::new(None),
        }
    }

    pub fn http(&self) -> &Client {
        &self.http
    }

    pub fn set_cookies(&self, raw_cookie_str: &str) -> bool {
        let trimmed = raw_cookie_str.trim();
        if trimmed.is_empty() {
            self.clear_cookies();
            return false;
        }
        let parsed = CookieSession::from_raw(trimmed);
        let authed = parsed.is_authenticated();
        if let Ok(mut guard) = self.session.write() {
            *guard = if authed { Some(parsed) } else { None };
        }
        authed
    }

    pub fn clear_cookies(&self) {
        if let Ok(mut guard) = self.session.write() {
            *guard = None;
        }
    }

    pub fn has_auth_cookies(&self) -> bool {
        self.session
            .read()
            .ok()
            .and_then(|g| g.as_ref().map(CookieSession::is_authenticated))
            .unwrap_or(false)
    }

    pub fn cookie_header(&self) -> Option<String> {
        self.session
            .read()
            .ok()
            .and_then(|g| g.as_ref().map(CookieSession::header_value))
    }

    pub fn cached_visitor_id(&self) -> Option<String> {
        self.visitor_id.read().ok().and_then(|g| g.clone())
    }

    fn effective_version(&self, kind: InnerTubeClientKind) -> String {
        if kind == InnerTubeClientKind::WebRemix {
            if let Ok(guard) = self.web_remix_version.read() {
                if !guard.is_empty() {
                    return guard.clone();
                }
            }
        }
        kind.client_version().to_string()
    }

    pub async fn ensure_visitor_id(&self) -> String {
        if let Some(existing) = self.cached_visitor_id() {
            if !existing.is_empty() {
                return existing;
            }
        }
        let fetched = self.scrape_music_bootstrap().await;
        let resolved = fetched.unwrap_or_default();
        if let Ok(mut guard) = self.visitor_id.write() {
            *guard = Some(resolved.clone());
        }
        resolved
    }

    async fn scrape_music_bootstrap(&self) -> Option<String> {
        static VISITOR_RE: OnceLock<Regex> = OnceLock::new();
        static VERSION_RE: OnceLock<Regex> = OnceLock::new();
        let vis_re = VISITOR_RE.get_or_init(|| {
            Regex::new(r#"(?:"VISITOR_DATA"\s*:\s*"([^"]+)"|(Cg[stuv][A-Za-z0-9_-]{15,}(?:%3D)*))"#)
                .expect("visitor regex")
        });
        let ver_re = VERSION_RE.get_or_init(|| {
            Regex::new(r#""INNERTUBE_CLIENT_VERSION"\s*:\s*"(1\.\d{8}\.\d{2}\.\d{2})""#)
                .expect("version regex")
        });

        for url in [
            "https://music.youtube.com/sw.js_data",
            "https://music.youtube.com/",
        ] {
            let Ok(resp) = self
                .http
                .get(url)
                .header("User-Agent", InnerTubeClientKind::WebRemix.user_agent())
                .header("Referer", "https://music.youtube.com/")
                .header("Cookie", CONSENT_COOKIE)
                .send()
                .await
            else {
                continue;
            };
            let Ok(text) = resp.text().await else {
                continue;
            };
            if let Some(ver) = ver_re
                .captures(&text)
                .and_then(|c| c.get(1))
                .map(|m| m.as_str().to_string())
            {
                if let Ok(mut guard) = self.web_remix_version.write() {
                    *guard = ver;
                }
            }
            if let Some(caps) = vis_re.captures(&text) {
                if let Some(v) = caps.get(1).or_else(|| caps.get(2)) {
                    let s = v.as_str().to_string();
                    if !s.is_empty() {
                        return Some(s);
                    }
                }
            }
        }
        None
    }

    pub fn build_context(&self, kind: InnerTubeClientKind, visitor_id: &str) -> Value {
        let mut client = Map::new();
        client.insert("clientName".into(), Value::String(kind.as_str().into()));
        client.insert(
            "clientVersion".into(),
            Value::String(self.effective_version(kind)),
        );
        client.insert("hl".into(), Value::String("en".into()));
        client.insert("gl".into(), Value::String("US".into()));
        if !visitor_id.is_empty()
            && matches!(
                kind,
                InnerTubeClientKind::WebRemix
                    | InnerTubeClientKind::AndroidMusic
                    | InnerTubeClientKind::TvHtml5
            )
        {
            client.insert("visitorData".into(), Value::String(visitor_id.into()));
        }

        match kind {
            InnerTubeClientKind::WebRemix => {}
            InnerTubeClientKind::VisionOs => {
                client.insert("deviceMake".into(), Value::String("Apple".into()));
                client.insert(
                    "deviceModel".into(),
                    Value::String("RealityDevice14,1".into()),
                );
                client.insert("osName".into(), Value::String("visionOS".into()));
                client.insert("osVersion".into(), Value::String("2.6.22O785".into()));
                client.insert("utcOffsetMinutes".into(), json!(0));
            }
            InnerTubeClientKind::IosProducer => {
                client.insert("deviceMake".into(), Value::String("Apple".into()));
                client.insert("deviceModel".into(), Value::String("iPhone16,2".into()));
                client.insert("osName".into(), Value::String("iPhone".into()));
                client.insert("osVersion".into(), Value::String("18.7.3.22H217".into()));
                client.insert("utcOffsetMinutes".into(), json!(0));
            }
            InnerTubeClientKind::AndroidVr => {
                client.insert("androidSdkVersion".into(), json!(34));
                client.insert("deviceMake".into(), Value::String("Oculus".into()));
                client.insert("deviceModel".into(), Value::String("Quest 3".into()));
                client.insert("osName".into(), Value::String("Android".into()));
                client.insert("osVersion".into(), Value::String("14".into()));
                client.insert("utcOffsetMinutes".into(), json!(0));
            }
            InnerTubeClientKind::AndroidMusic => {
                client.insert("androidSdkVersion".into(), json!(34));
                client.insert("osName".into(), Value::String("Android".into()));
                client.insert("osVersion".into(), Value::String("14".into()));
                client.insert("platform".into(), Value::String("MOBILE".into()));
            }
            InnerTubeClientKind::TvHtml5 => {
                client.insert("clientScreen".into(), Value::String("WATCH".into()));
                client.insert("platform".into(), Value::String("TV".into()));
            }
            InnerTubeClientKind::Android => {
                client.insert("androidSdkVersion".into(), json!(35));
                client.insert("osName".into(), Value::String("Android".into()));
                client.insert("osVersion".into(), Value::String("15".into()));
                client.insert("platform".into(), Value::String("MOBILE".into()));
            }
        }

        json!({
            "client": Value::Object(client),
            "user": {
                "lockedSafetyMode": false
            }
        })
    }

    pub async fn post_innertube(
        &self,
        kind: InnerTubeClientKind,
        endpoint: &str,
        payload: Value,
    ) -> Result<Value, YtmError> {
        let try_signed_in = kind == InnerTubeClientKind::WebRemix && self.has_auth_cookies();
        if try_signed_in {
            match self
                .post_innertube_with_auth(kind, endpoint, payload.clone(), true)
                .await
            {
                Ok(val) => return Ok(val),
                Err(_) => {
                    return self
                        .post_innertube_with_auth(kind, endpoint, payload, false)
                        .await;
                }
            }
        }
        self.post_innertube_with_auth(kind, endpoint, payload, false)
            .await
    }

    pub async fn post_innertube_signed_in(
        &self,
        endpoint: &str,
        payload: Value,
    ) -> Result<Value, YtmError> {
        if !self.has_auth_cookies() {
            return Err(YtmError::Protocol(
                "YouTube Music account is not signed in".into(),
            ));
        }
        self.post_innertube_with_auth(InnerTubeClientKind::WebRemix, endpoint, payload, true)
            .await
    }

    pub async fn post_innertube_with_auth(
        &self,
        kind: InnerTubeClientKind,
        endpoint: &str,
        payload: Value,
        signed_in: bool,
    ) -> Result<Value, YtmError> {
        let needs_visitor = matches!(
            kind,
            InnerTubeClientKind::WebRemix
                | InnerTubeClientKind::AndroidMusic
                | InnerTubeClientKind::TvHtml5
        );
        let visitor = if needs_visitor {
            self.ensure_visitor_id().await
        } else {
            String::new()
        };
        let url = format!("{}/{}?prettyPrint=false", kind.api_base(), endpoint);
        let version = self.effective_version(kind);

        let mut body_map = match payload {
            Value::Object(map) => map,
            _ => Map::new(),
        };
        body_map.insert("context".into(), self.build_context(kind, &visitor));
        let body_value = Value::Object(body_map);

        let session_snapshot = if signed_in {
            self.session.read().ok().and_then(|g| g.clone())
        } else {
            None
        };

        let mut last_status = None;
        for attempt in 0..2 {
            let mut request = self
                .http
                .post(&url)
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .header("Accept-Language", "en-US,en;q=0.9")
                .header("X-YouTube-Client-Name", kind.client_id())
                .header("X-YouTube-Client-Version", &version)
                .header("Origin", kind.origin())
                .header("Referer", format!("{}/", kind.origin()))
                .header("User-Agent", kind.user_agent());

            if !visitor.is_empty() {
                request = request.header("X-Goog-Visitor-Id", &visitor);
            }

            if let Some(ref sess) = session_snapshot {
                if let Some(auth) = sess.authorization_header(kind.origin()) {
                    request = request
                        .header("Cookie", sess.header_value())
                        .header("Authorization", auth)
                        .header("X-Origin", kind.origin())
                        .header("X-Goog-AuthUser", "0");
                    if let Some(ref page_id) = sess.page_id {
                        request = request.header("X-Goog-PageId", page_id);
                    }
                }
            } else if kind == InnerTubeClientKind::WebRemix {
                request = request.header("Cookie", CONSENT_COOKIE);
            }

            let resp = request.json(&body_value).send().await?;
            let status = resp.status();
            if signed_in {
                let resp_headers = resp.headers().clone();
                if let Ok(mut guard) = self.session.write() {
                    if let Some(ref mut active) = *guard {
                        active.merge_set_cookies(&resp_headers);
                    }
                }
            }
            let text = resp.text().await?;
            if status.is_success() {
                let value: Value = serde_json::from_str(&text)?;
                if let Some(new_visitor) = value
                    .get("responseContext")
                    .and_then(|c| c.get("visitorData"))
                    .and_then(|v| v.as_str())
                {
                    if !new_visitor.is_empty() && visitor.is_empty() {
                        if let Ok(mut guard) = self.visitor_id.write() {
                            *guard = Some(new_visitor.to_string());
                        }
                    }
                }
                return Ok(value);
            }

            last_status = Some(status);
            if attempt == 0 && (status.as_u16() == 403 || status.is_server_error()) {
                if !signed_in && kind == InnerTubeClientKind::WebRemix {
                    if let Ok(mut guard) = self.visitor_id.write() {
                        *guard = None;
                    }
                    let _ = self.ensure_visitor_id().await;
                }
                tokio::time::sleep(Duration::from_millis(250)).await;
                continue;
            }
            break;
        }

        Err(YtmError::Protocol(format!(
            "InnerTube {} {} returned HTTP {}",
            kind.as_str(),
            endpoint,
            last_status.map_or(0, |s| s.as_u16())
        )))
    }

    pub async fn browse_home(
        &self,
        params: Option<&str>,
        continuation: Option<&str>,
    ) -> Result<Value, YtmError> {
        let mut payload = Map::new();
        if let Some(token) = continuation.map(str::trim).filter(|s| !s.is_empty()) {
            payload.insert("continuation".into(), Value::String(token.to_string()));
        } else {
            payload.insert("browseId".into(), Value::String("FEmusic_home".into()));
            if let Some(p) = params.map(str::trim).filter(|s| !s.is_empty()) {
                payload.insert("params".into(), Value::String(p.to_string()));
            }
        }
        self.post_innertube(InnerTubeClientKind::WebRemix, "browse", Value::Object(payload))
            .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cookie_session_parses_headers_and_netscape_files_and_builds_sapisidhash() {
        let s = CookieSession::from_raw("SID=abc; SAPISID=secret123/xyz; __Secure-1PSID=def");
        assert!(s.is_authenticated());
        assert_eq!(s.sapisid(), Some("secret123/xyz"));
        assert!(s.header_value().contains("SOCS=CAISAiAD"));

        let auth = build_sapisidhash_header("secret123/xyz", "https://music.youtube.com", 1700000000);
        assert!(auth.starts_with("SAPISIDHASH 1700000000_"));
        assert!(auth.contains("SAPISID1PHASH 1700000000_"));
        assert!(auth.contains("SAPISID3PHASH 1700000000_"));

        let netscape = "# Netscape HTTP Cookie File\n#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t2147483647\t__Secure-3PAPISID\tnscookie99\n";
        let ns = CookieSession::from_raw(netscape);
        assert!(ns.is_authenticated());
        assert_eq!(ns.sapisid(), Some("nscookie99"));
    }
}

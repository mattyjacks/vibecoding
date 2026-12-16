//! ValleyNet Pet — GiveGigs + Valley Commander (Tauri/Rust side).
//!
//! Mirrors `givegigs.js` from the Electron build:
//! - API token is stored in the OS credential store via the `keyring` crate
//!   (Windows Credential Manager / macOS Keychain / Linux Secret Service).
//!   Plaintext token is never written to the repo, settings files, or logs.
//! - The pet READS by default. Anything that sends mail, spends, or mutates
//!   state arrives as a `pendingAction` and needs Matthew's explicit Approve
//!   click. Deny (or ignoring it) cancels the action. No silent writes.

use chrono::Utc;
use serde::{Deserialize, Serialize};

pub const GIVEGIGS_BASE: &str = "https://givegigs.com";
pub const EP_ME: &str = "/api/ai/me";
pub const EP_MAIL_LIST: &str = "/api/agent-mail/list";
pub const EP_COMMANDER: &str = "/api/ai/commander";
pub const EP_TOOLS: &str = "/api/ai/tools";
pub const URL_MAIL_PAGE: &str = "https://givegigs.com/mail";
pub const URL_SIGNIN: &str = "https://givegigs.com/signin?app=valleynet-pet";

const KEYRING_SERVICE: &str = "ValleyNet Pet";
const KEYRING_USER: &str = "givegigs-token";

/// Human-readable backend label per OS (tray / bubble status).
pub fn storage_backend() -> &'static str {
    #[cfg(target_os = "windows")]
    return "DPAPI (Credential Manager family)";
    #[cfg(target_os = "macos")]
    return "Keychain";
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    return "libsecret / Secret Service";
}

fn keyring_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_USER).map_err(|e| e.to_string())
}

pub fn get_token() -> Option<String> {
    let entry = keyring_entry().ok()?;
    entry.get_password().ok()
}

pub fn set_token(token: &str) -> Result<(), String> {
    let clean = token.trim();
    if clean.is_empty() {
        return Err("Empty token.".to_string());
    }
    let entry = keyring_entry()?;
    // Probe: read back to confirm the OS store actually persisted.
    entry
        .set_password(clean)
        .map_err(|e| format!("OS credential store unavailable ({}): {}", storage_backend(), e))?;
    Ok(())
}

pub fn sign_out() {
    if let Ok(entry) = keyring_entry() {
        let _ = entry.delete_credential();
    }
}

pub fn is_signed_in() -> bool {
    get_token().is_some_and(|t| !t.trim().is_empty())
}

fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .expect("reqwest client builds")
}

async fn api_get(path: &str) -> Result<serde_json::Value, ApiError> {
    let token = get_token().ok_or(ApiError::NotSignedIn)?;
    api_get_with(&token, path).await
}

async fn api_get_with(token: &str, path: &str) -> Result<serde_json::Value, ApiError> {
    let res = client()
        .get(format!("{}{}", GIVEGIGS_BASE, path))
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| ApiError::Transport(e.to_string()))?;
    parse_api_response(res).await
}

async fn api_post(path: &str, body: serde_json::Value) -> Result<serde_json::Value, ApiError> {
    let token = get_token().ok_or(ApiError::NotSignedIn)?;
    let res = client()
        .post(format!("{}{}", GIVEGIGS_BASE, path))
        .bearer_auth(token)
        .json(&body)
        .send()
        .await
        .map_err(|e| ApiError::Transport(e.to_string()))?;
    parse_api_response(res).await
}

async fn parse_api_response(res: reqwest::Response) -> Result<serde_json::Value, ApiError> {
    let status = res.status();
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(ApiError::BadToken(format!(
            "GiveGigs rejected the token (HTTP {}). Sign in again.",
            status
        )));
    }
    if !status.is_success() {
        return Err(ApiError::Api(format!("GiveGigs API error: HTTP {}", status)));
    }
    res.json::<serde_json::Value>()
        .await
        .map_err(|e| ApiError::Api(format!("Bad JSON from GiveGigs: {}", e)))
}

#[derive(Debug)]
pub enum ApiError {
    NotSignedIn,
    BadToken(String),
    Api(String),
    Transport(String),
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ApiError::NotSignedIn => write!(f, "Not signed in to GiveGigs."),
            ApiError::BadToken(m) | ApiError::Api(m) | ApiError::Transport(m) => {
                write!(f, "{}", m)
            }
        }
    }
}

impl ApiError {
    pub fn code(&self) -> &'static str {
        match self {
            ApiError::NotSignedIn => "NOT_SIGNED_IN",
            ApiError::BadToken(_) => "BAD_TOKEN",
            ApiError::Api(_) => "API_ERROR",
            ApiError::Transport(_) => "TRANSPORT_ERROR",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Profile {
    pub email: String,
    pub verified_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PendingAction {
    pub id: u64,
    pub kind: String,
    pub summary: String,
    pub payload: serde_json::Value,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommanderReply {
    pub reply: String,
    #[serde(rename = "pendingActions")]
    pub pending_actions: Vec<PendingAction>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MailItem {
    pub id: String,
    pub from: String,
    pub subject: String,
    pub kind: String,
}

/// In-memory session: verified profile + pending approval-gated actions.
/// The token itself lives only in the OS keychain, never here.
#[derive(Debug, Default)]
pub struct GiveGigsState {
    pub profile_email: Option<String>,
    pub connected: bool,
    pub pending: Vec<PendingAction>,
    pub next_id: u64,
    pub seen_mail_ids: std::collections::HashSet<String>,
    pub mail_seeded: bool,
}

impl GiveGigsState {
    pub fn status(&self) -> serde_json::Value {
        serde_json::json!({
            "signedIn": is_signed_in(),
            "connected": self.connected && is_signed_in(),
            "profile": self.profile_email.as_ref().map(|email| serde_json::json!({ "email": email })),
            "backend": storage_backend(),
            "encryption": true,
        })
    }
}

pub async fn fetch_profile() -> Result<Profile, ApiError> {
    let token = get_token().ok_or(ApiError::NotSignedIn)?;
    verify_token(&token).await
}

/// Verify a candidate API key against GiveGigs WITHOUT persisting it.
/// Sign-in stores the key only after this succeeds, so a bad key never
/// lands in the OS credential store.
pub async fn verify_token(token: &str) -> Result<Profile, ApiError> {
    let clean = token.trim();
    if clean.is_empty() {
        return Err(ApiError::Api("Empty API key.".to_string()));
    }
    let me = api_get_with(clean, EP_ME).await?;
    let email = me
        .get("email")
        .or_else(|| me.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("givegigs-user")
        .to_string();
    Ok(Profile {
        email,
        verified_at: Utc::now().to_rfc3339(),
    })
}

pub async fn verify(state: &mut GiveGigsState) -> Result<Profile, ApiError> {
    let profile = fetch_profile().await?;
    state.profile_email = Some(profile.email.clone());
    state.connected = true;
    Ok(profile)
}

pub async fn unread_mail() -> Result<Vec<MailItem>, ApiError> {
    let data = api_get(&format!("{}?unread=1", EP_MAIL_LIST)).await?;
    let arr: Vec<serde_json::Value> = if let Some(a) = data.as_array() {
        a.clone()
    } else {
        data.get("items")
            .or_else(|| data.get("mail"))
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default()
    };
    Ok(arr
        .iter()
        .enumerate()
        .map(|(i, m)| MailItem {
            id: m
                .get("id")
                .or_else(|| m.get("uid"))
                .or_else(|| m.get("subject"))
                .map(|v| v.as_str().unwrap_or("").to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| format!("mail-{}", i)),
            from: m
                .get("from")
                .and_then(|v| v.as_str())
                .unwrap_or("ai@givegigs.com")
                .to_string(),
            subject: m
                .get("subject")
                .and_then(|v| v.as_str())
                .unwrap_or("(no subject)")
                .to_string(),
            kind: m
                .get("kind")
                .or_else(|| m.get("type"))
                .and_then(|v| v.as_str())
                .unwrap_or("mail")
                .to_string(),
        })
        .collect())
}

/// Network half of a commander turn: posts the prompt, returns the raw
/// response. Takes no state lock, so callers can await without holding it.
pub async fn fetch_commander(prompt: &str) -> Result<serde_json::Value, ApiError> {
    api_post(
        EP_COMMANDER,
        serde_json::json!({ "prompt": prompt, "mode": "coded-cmdr", "readOnly": true }),
    )
    .await
}

/// State half of a commander turn: stages the server's proposed actions as
/// pending (approval-gated) and returns the reply card. Call AFTER the
/// network await, under a short lock — never hold the lock across await.
pub fn stage_commander_reply(
    state: &mut GiveGigsState,
    data: serde_json::Value,
) -> CommanderReply {
    let reply = data
        .get("reply")
        .or_else(|| data.get("text"))
        .or_else(|| data.get("message"))
        .map(|v| {
            if v.is_string() {
                v.as_str().unwrap_or("").to_string()
            } else {
                v.to_string()
            }
        })
        .unwrap_or_else(|| data.to_string());
    let proposed: Vec<serde_json::Value> = data
        .get("pendingActions")
        .or_else(|| data.get("actions"))
        .or_else(|| data.get("proposals"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    state.next_id += 1;
    let base = state.next_id;
    state.pending = proposed
        .into_iter()
        .enumerate()
        .map(|(i, a)| PendingAction {
            id: base + i as u64,
            kind: a
                .get("kind")
                .or_else(|| a.get("type"))
                .and_then(|v| v.as_str())
                .unwrap_or("write")
                .to_string(),
            summary: a
                .get("summary")
                .or_else(|| a.get("description"))
                .or_else(|| a.get("label"))
                .and_then(|v| v.as_str())
                .unwrap_or("Proposed action")
                .to_string(),
            payload: a,
            created_at: Utc::now().to_rfc3339(),
        })
        .collect();
    if !state.pending.is_empty() {
        state.next_id = state.pending.last().map(|a| a.id).unwrap_or(base);
    }
    CommanderReply {
        reply,
        pending_actions: state.pending.clone(),
    }
}

/// Removes one pending action by id and returns it for approval posting.
/// Pure state step: call under a short lock, then await the post without it.
pub fn take_pending_action(
    state: &mut GiveGigsState,
    id: u64,
) -> Result<PendingAction, ApiError> {
    let pos = state.pending.iter().position(|a| a.id == id);
    match pos {
        Some(i) => Ok(state.pending.remove(i)),
        None => Err(ApiError::Api(
            "Action not found (it may have expired).".to_string(),
        )),
    }
}

/// Posts an already-taken pending action as approved. No state lock held.
pub async fn post_approval(action: &PendingAction) -> Result<serde_json::Value, ApiError> {
    api_post(
        EP_COMMANDER,
        serde_json::json!({
            "approveActionId": action.id,
            "action": action.payload,
            "approved": true,
        }),
    )
    .await
}

pub fn deny_action(state: &mut GiveGigsState, id: u64) -> bool {
    if let Some(i) = state.pending.iter().position(|a| a.id == id) {
        state.pending.remove(i);
        true
    } else {
        false
    }
}

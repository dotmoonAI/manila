//! Your DotMoon account, the same one as in Moonwalk. Everything in Manilla works without it. Only Moonwalk and other AIs need you
//! signed in before they may open your folders. Nothing about your files goes to it.
use crate::{drawer, os, update::OFFLINE, words, App, Reply};
use base64::{engine::general_purpose::{STANDARD, URL_SAFE_NO_PAD}, Engine};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, io::{self, Read, Write}, net::{TcpListener, TcpStream}, path::Path, sync::{atomic::{AtomicU64, Ordering::SeqCst}, Mutex}, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter, Manager, State};

// Both are public by design.
const URL: &str = "https://fylqlenmittrkeksbmyw.supabase.co";
const KEY: &str = "sb_publishable_Y5QWrq6JsFb824tDzddhzQ_rqTtEWPU";
/// The one the sign-in may send you back to. Moonwalk and Pallow use it too, one at a time.
const PORT: u16 = 53682;
const FILE: &str = "account";
const FAILED: &str = "That didn’t work.";

#[derive(Clone, Deserialize, Serialize)]
struct Who { name: String, refresh: String }
#[derive(Default)]
pub struct Account { who: Mutex<Option<Who>>, turn: AtomicU64 }
impl Account {
    pub fn open(data: &Path) -> Self { Account { who: Mutex::new(fs::read(data.join(FILE)).ok().and_then(|b| os::unseal(&b)).and_then(|b| serde_json::from_slice(&b).ok())), ..Default::default() } }
    /// What to call you, when you are signed in.
    pub fn name(&self) -> Option<String> { self.who.lock().unwrap().as_ref().map(|w| w.name.clone()) }
}

fn server() -> String { if cfg!(feature = "driven") { std::env::var("MANILLA_SERVER").unwrap_or(URL.into()) } else { URL.into() } }
fn http() -> Reply<reqwest::Client> { reqwest::Client::builder().connect_timeout(Duration::from_secs(8)).timeout(Duration::from_secs(30)).build().map_err(|_| OFFLINE.into()) }
/// The status is 0 when there was no answer.
async fn token(kind: &str, body: Value) -> Result<Value, u16> {
    let answer = http().map_err(|_| 0u16)?.post(format!("{}/auth/v1/token?grant_type={kind}", server())).header("apikey", KEY).json(&body).send().await.map_err(|_| 0u16)?;
    let status = answer.status().as_u16();
    if status < 400 { answer.json().await.map_err(|_| 0) } else { Err(status) }
}
fn read(said: &Value) -> Option<Who> {
    let user = &said["user"];
    let full = ["full_name", "name", "user_name"].iter().find_map(|k| user["user_metadata"][k].as_str()).or(user["email"].as_str()).unwrap_or("");
    Some(Who { name: full.split_whitespace().next().unwrap_or("").into(), refresh: said["refresh_token"].as_str()?.into() })
}
fn keep(state: &App, who: Who) -> Option<()> {
    let file = state.data.join(FILE);
    let _ = fs::remove_file(&file);
    let mut open = fs::OpenOptions::new(); open.write(true).create_new(true);
    #[cfg(unix)]
    { use std::os::unix::fs::OpenOptionsExt; open.mode(0o600); }
    open.open(file).ok()?.write_all(&os::seal(&serde_json::to_vec(&who).ok()?)?).ok()?;
    *state.account.who.lock().unwrap() = Some(who);
    Some(())
}
/// Without you, nobody else comes in either.
fn gone(app: &AppHandle) -> Option<Who> {
    let state = app.state::<App>();
    let _ = fs::remove_file(state.data.join(FILE));
    let was = state.account.who.lock().unwrap().take();
    drawer::close(app);
    let _ = app.emit_to("main", "account", Value::Null);
    was
}

/// Whether the sign-in from last time still counts. Without internet it does.
pub async fn check(app: AppHandle) {
    let state = app.state::<App>();
    let Some(was) = state.account.who.lock().unwrap().clone() else { return };
    let said = token("refresh_token", json!({ "refresh_token": was.refresh })).await;
    // You may have signed out in the meantime.
    if state.account.who.lock().unwrap().as_ref().is_none_or(|w| w.refresh != was.refresh) { return }
    match said { Ok(said) => { read(&said).and_then(|who| keep(&state, who)); } Err(400 | 401 | 403) => { gone(&app); } Err(_) => {} }
}

#[tauri::command]
pub async fn sign_in(app: AppHandle, provider: String) -> Reply<String> {
    if !["google", "github"].contains(&provider.as_str()) { return Err(FAILED.into()) }
    let mine = app.state::<App>().account.turn.fetch_add(1, SeqCst) + 1;
    let mut random = [0u8; 32];
    getrandom::fill(&mut random).map_err(|_| FAILED)?;
    let secret = URL_SAFE_NO_PAD.encode(random);
    let link = format!("{}/auth/v1/authorize?provider={provider}&redirect_to=http%3A%2F%2F127.0.0.1%3A{PORT}%2Fcallback&code_challenge={}&code_challenge_method=s256", server(), URL_SAFE_NO_PAD.encode(Sha256::digest(&secret)));
    let waits = app.clone();
    let code = tauri::async_runtime::spawn_blocking(move || {
        let state = waits.state::<App>();
        let still = || state.account.turn.load(SeqCst) == mine;
        // The one before this needs a moment to let go of the door.
        let mut door = TcpListener::bind(("127.0.0.1", PORT));
        for _ in 0..20 { if door.is_ok() { break } std::thread::sleep(Duration::from_millis(50)); door = TcpListener::bind(("127.0.0.1", PORT)); }
        let door = door.map_err(|_| "Another app is signing in right now. Try again in a moment.")?;
        browse(&link)?;
        wait(door, state.portuguese, still)
    }).await.map_err(|_| FAILED)??;
    let said = token("pkce", json!({ "auth_code": code, "code_verifier": secret })).await.map_err(|status| if status == 0 { OFFLINE } else { FAILED })?;
    let state = app.state::<App>();
    if state.account.turn.load(SeqCst) != mine { return Err(String::new()) }
    read(&said).and_then(|who| keep(&state, who)).ok_or(FAILED)?;
    if let Some(window) = app.get_webview_window("main") { let _ = window.unminimize(); let _ = window.set_focus(); }
    Ok(state.account.name().unwrap_or_default())
}
/// You went away from it, so it no longer waits for the browser.
#[tauri::command]
pub fn sign_in_stop(state: State<App>) { state.account.turn.fetch_add(1, SeqCst); }
#[tauri::command]
pub async fn sign_out(app: AppHandle) {
    let Some(was) = gone(&app) else { return };
    tauri::async_runtime::spawn(async move {
        let Ok(said) = token("refresh_token", json!({ "refresh_token": was.refresh })).await else { return };
        let (Ok(http), Some(access)) = (http(), said["access_token"].as_str()) else { return };
        let _ = http.post(format!("{}/auth/v1/logout?scope=local", server())).header("apikey", KEY).bearer_auth(access).send().await;
    });
}

fn browse(link: &str) -> Reply<()> {
    #[cfg(feature = "driven")]
    if std::env::var_os("MANILLA_SERVER").is_some() { let link = link.to_owned(); tauri::async_runtime::spawn(async move { if let Ok(http) = http() { let _ = http.get(link).send().await; } }); return Ok(()) }
    os::browse(link)
}
fn wait(door: TcpListener, portuguese: bool, still: impl Fn() -> bool) -> Reply<String> {
    door.set_nonblocking(true).map_err(words)?;
    let from = Instant::now();
    while still() && from.elapsed() < Duration::from_secs(300) {
        match door.accept() {
            Ok((line, _)) => if let Some(answer) = hear(line, portuguese) { return answer },
            Err(e) if e.kind() == io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(40)),
            Err(_) => std::thread::sleep(Duration::from_millis(200)),
        }
    }
    // Nobody is waiting for this one anymore.
    Err(if still() { "That took too long. Try again." } else { "" }.into())
}
/// The browser comes by with the answer. It may also ask for other things, like an icon.
fn hear(mut line: TcpStream, portuguese: bool) -> Option<Reply<String>> {
    line.set_nonblocking(false).ok()?;
    line.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    let mut said = [0u8; 8192];
    let n = line.read(&mut said).ok()?;
    let answer = String::from_utf8_lossy(&said[..n]).lines().next().and_then(answer);
    let (status, page) = match &answer { Some(a) => ("200 OK", landing(a.is_ok(), portuguese)), None => ("404 Not Found", String::new()) };
    let _ = line.write_all(format!("HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{page}", page.len()).as_bytes());
    answer
}
fn answer(line: &str) -> Option<Reply<String>> {
    let link = reqwest::Url::parse("http://127.0.0.1").ok()?.join(line.strip_prefix("GET ")?.split(' ').next()?).ok()?;
    if link.path() != "/callback" { return None }
    let get = |key: &str| link.query_pairs().find(|(k, _)| k == key).map(|(_, v)| v.into_owned());
    match (get("code"), get("error")) { (Some(code), _) => Some(Ok(code)), (_, Some(_)) => Some(Err(FAILED.into())), _ => None }
}
/// What the browser shows then. Everything it needs is in it.
fn landing(worked: bool, portuguese: bool) -> String {
    let (title, text) = match (portuguese, worked) {
        (false, true) => ("You’re in.", "Go back to Manilla. You can close this tab."),
        (false, false) => ("That didn’t work.", "Go back to Manilla and try again."),
        (true, true) => ("Pronto, entrou.", "Volte para o Manilla. Pode fechar esta aba."),
        (true, false) => ("Não deu certo.", "Volte para o Manilla e tente de novo."),
    };
    include_str!("landing.html").replace("{{font}}", &STANDARD.encode(include_bytes!("../ui/hanken-latin.woff2"))).replace("{{state}}", if worked { "in" } else { "out" })
        .replace("{{lang}}", if portuguese { "pt-BR" } else { "en" }).replace("{{title}}", title).replace("{{text}}", text)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn hears_the_browser() {
        assert_eq!(answer("GET /callback?code=a%2Bb HTTP/1.1"), Some(Ok("a+b".into())));
        assert_eq!(answer("GET /callback?error=x HTTP/1.1"), Some(Err(FAILED.into())));
        for other in ["GET /favicon.ico HTTP/1.1", "GET /callback HTTP/1.1", "nonsense"] { assert_eq!(answer(other), None) }
    }
    #[test]
    fn the_page_is_whole() { for (worked, portuguese) in [(true, true), (true, false), (false, true), (false, false)] { let page = landing(worked, portuguese); assert!(!page.contains("{{") && page.contains("Manilla")) } }
    #[test]
    fn keeps_who_you_are() {
        let who = read(&json!({ "refresh_token": "r", "user": { "email": "n@x.y", "user_metadata": { "full_name": "Neil Armstrong" } } })).unwrap();
        assert_eq!((who.name.as_str(), who.refresh.as_str()), ("Neil", "r"));
        assert!(read(&json!({})).is_none());
        let folder = tempfile::tempdir().unwrap();
        let app = App::bare(folder.path().into(), vec![]);
        assert_eq!(app.account.name(), None);
        keep(&app, who).unwrap();
        assert_eq!(Account::open(folder.path()).name().as_deref(), Some("Neil"));
        fs::write(folder.path().join(FILE), "broken").unwrap();
        assert_eq!(Account::open(folder.path()).name(), None);
    }
    #[test]
    fn stops_waiting_when_you_leave() { assert_eq!(wait(TcpListener::bind("127.0.0.1:0").unwrap(), false, || false), Err(String::new())) }
}

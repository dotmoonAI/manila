#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod account;
mod drawer;
mod files;
mod looks;
mod os;
mod throw;
mod thumbs;
mod update;

use base64::{prelude::BASE64_STANDARD, Engine};
use files::{words, Done, Item};
use looks::{Look, Looks};
use notify::{RecursiveMode, Watcher};
use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, path::{Path, PathBuf}, sync::{atomic::{AtomicU64, Ordering::Relaxed}, mpsc, Mutex}, time::{Duration, Instant}};
use tauri::{http::Response, AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};

type Reply<T> = Result<T, String>;

struct App { data: PathBuf, looks: Mutex<Looks>, settings: Mutex<Value>, places: Vec<Place>, watcher: Mutex<Option<notify::RecommendedWatcher>>, asked: AtomicU64, open: Mutex<Option<PathBuf>>, portuguese: bool, next: Mutex<Option<PathBuf>>, drawer: drawer::Drawer, account: account::Account, throw: throw::Throw }

/// One of the folders everybody has. It can't be renamed or thrown away.
struct Place { name: String, path: PathBuf, look: Look }
fn places(portuguese: bool) -> Vec<Place> {
    let all = [
        (dirs::download_dir(), "Downloads", "Downloads", "download-simple", Some([0.73, 0.165, 143.0])),
        (dirs::desktop_dir(), "Desktop", "Área de Trabalho", "desktop", None),
        (dirs::document_dir(), "Documents", "Documentos", "file-text", Some([0.86, 0.085, 81.0])),
        (dirs::picture_dir(), "Pictures", "Imagens", "image", Some([0.73, 0.165, 300.0])),
        (dirs::audio_dir(), "Music", "Músicas", "music-notes", Some([0.73, 0.165, 347.0])),
        (dirs::video_dir(), "Videos", "Vídeos", "film-slate", Some([0.73, 0.165, 34.0])),
        (dirs::home_dir(), "Home", "Início", "house", None),
    ];
    let home = dirs::home_dir();
    let mut out: Vec<Place> = vec![];
    for (path, en, pt, icon, color) in all {
        let Some(path) = path.filter(|p| p.is_dir()) else { continue };
        // Someone without such a folder gets their home for an answer.
        if en != "Home" && Some(&path) == home.as_ref() || out.iter().any(|p| p.path == path) { continue }
        out.push(Place { name: (if portuguese { pt } else { en }).into(), path, look: Look { icon: Some(icon.into()), color } });
    }
    out
}

#[derive(Serialize)]
struct Thing { #[serde(flatten)] item: Item, #[serde(skip_serializing_if = "Option::is_none")] look: Option<Look>, #[serde(skip_serializing_if = "std::ops::Not::not")] fixed: bool }
#[derive(Serialize)]
struct Part { name: String, path: PathBuf, #[serde(skip_serializing_if = "Option::is_none")] color: Option<[f64; 3]> }
#[derive(Serialize)]
struct Room { path: PathBuf, name: String, look: Option<Look>, parts: Vec<Part>, items: Vec<Thing> }

impl App {
    fn bare(data: PathBuf, places: Vec<Place>) -> Self { App { looks: Mutex::new(Looks::open(data.join("looks.json"))), account: account::Account::open(&data), throw: throw::Throw::open(&data), data, settings: Mutex::new(json!({})), places, watcher: Mutex::default(), asked: AtomicU64::new(0), open: Mutex::default(), portuguese: false, next: Mutex::default(), drawer: Default::default() } }
    fn desktop(&self) -> Option<&PathBuf> { self.places.iter().find(|p| p.look.icon.as_deref() == Some("desktop")).map(|p| &p.path) }
    fn place(&self, path: &Path) -> Option<&Place> { self.places.iter().find(|p| p.path == path) }
    fn thing(&self, mut item: Item, looks: &mut Looks) -> Thing {
        if !item.dir { return Thing { item, look: None, fixed: false } }
        let (place, own) = (self.place(&item.path), looks.get(&item.path));
        if let Some(place) = place { item.name = place.name.clone() }
        Thing { look: dressed(own, place), fixed: place.is_some(), item }
    }
}
/// What you chose wins. Without an icon of your own the usual one stays.
fn dressed(own: Option<Look>, place: Option<&Place>) -> Option<Look> {
    match (own, place) { (Some(own), Some(p)) => Some(Look { icon: own.icon.or_else(|| p.look.icon.clone()), color: own.color }), (own, p) => own.or_else(|| p.map(|p| p.look.clone())) }
}

#[tauri::command]
fn start(state: State<App>) -> Value { json!({ "settings": *state.settings.lock().unwrap(), "portuguese": state.portuguese, "open": state.open.lock().unwrap().take(), "desktop": state.desktop(), "version": env!("CARGO_PKG_VERSION"), "updated": update::spot(std::env::args()).is_some(), "account": state.account.name() }) }

#[tauri::command]
fn set(state: State<App>, name: String, value: Value) {
    let mut all = state.settings.lock().unwrap();
    all[name] = value;
    let _ = fs::write(state.data.join("settings.json"), all.to_string());
}

#[tauri::command(async)]
fn list(state: State<App>, path: PathBuf) -> Reply<Room> {
    let top = Part { name: String::new(), path: PathBuf::new(), color: None };
    if path.as_os_str().is_empty() {
        let mut looks = state.looks.lock().unwrap();
        let mut items: Vec<Thing> = state.places.iter().filter_map(|p| files::item(p.path.clone(), true)).map(|i| state.thing(i, &mut looks)).collect();
        for (name, path, loose) in os::drives(state.portuguese) {
            let own = looks.get(&path);
            let look = Look { icon: Some((if loose { "usb" } else { "hard-drive" }).into()), color: None };
            items.push(Thing { item: Item { name: name.clone(), path: path.clone(), dir: true, size: 0, time: 0, full: Some(true), place: None }, look: dressed(own, Some(&Place { name, path, look })), fixed: true });
        }
        return Ok(Room { path, name: String::new(), look: None, parts: vec![top], items });
    }
    if !path.is_absolute() { return Err("It’s gone.".into()) }
    let found = files::list(&path).map_err(words)?;
    // The way here starts at the closest place that is on the first page.
    let drives = os::drives(state.portuguese);
    let doors = state.places.iter().map(|p| (&p.name, &p.path)).chain(drives.iter().map(|d| (&d.0, &d.1)));
    let mut parts = vec![top];
    if let Some((name, door)) = doors.filter(|(_, p)| path.starts_with(p)).max_by_key(|(_, p)| p.components().count()) {
        let mut at = door.clone();
        parts.push(Part { name: name.clone(), path: at.clone(), color: None });
        for step in path.strip_prefix(door).into_iter().flat_map(|p| p.components()) { at.push(step); parts.push(Part { name: step.as_os_str().to_string_lossy().into(), path: at.clone(), color: None }) }
    } else { parts.push(Part { name: path.file_name().map_or_else(|| path.display().to_string(), |n| n.to_string_lossy().into()), path: path.clone(), color: None }) }
    let mut looks = state.looks.lock().unwrap();
    let look = dressed(looks.get(&path), state.place(&path));
    // A folder without a color of its own stands in the color of the one around it.
    for part in &mut parts { part.color = dressed(looks.get(&part.path), state.place(&part.path)).and_then(|l| l.color) }
    let items = found.into_iter().map(|i| state.thing(i, &mut looks)).collect();
    let moved = std::mem::take(&mut looks.moved);
    drop(looks);
    again(&state, moved);
    Ok(Room { name: parts.last().unwrap().name.clone(), path, look, parts, items })
}

#[tauri::command(async)]
fn peek(path: PathBuf) -> Reply<Value> { files::peek(&path).map(|(full, pictures)| json!({ "full": full, "pictures": pictures })).map_err(words) }

/// The first words of a file, to print on its paper.
#[tauri::command(async)]
fn lines(path: PathBuf) -> Option<String> { files::lines(&path) }

#[tauri::command(async)]
fn find(state: State<App>, path: PathBuf, text: String) -> Vec<Thing> {
    let my = state.asked.fetch_add(1, Relaxed) + 1;
    let Some(root) = Some(path).filter(|p| !p.as_os_str().is_empty()).or_else(dirs::home_dir) else { return vec![] };
    let found = files::find(&root, &text, || state.asked.load(Relaxed) != my);
    let mut looks = state.looks.lock().unwrap();
    found.into_iter().map(|i| state.thing(i, &mut looks)).collect()
}

#[tauri::command(async)]
fn open(path: PathBuf) -> Reply<()> { if files::there(&path) { os::open(&path) } else { Err("It’s gone.".into()) } }

#[tauri::command(async)]
fn make(path: PathBuf, name: String) -> Reply<PathBuf> { files::make(&path, &name).map_err(words) }

const FIXED: &str = "That one stays where it is.";
fn free(state: &App, paths: &[PathBuf]) -> Reply<()> { if paths.iter().any(|p| state.place(p).is_some() || p.parent().is_none()) { Err(FIXED.into()) } else { Ok(()) } }

/// Your looks go where the folders go, also for the rest of the system.
fn follow(state: &App, pairs: &[(PathBuf, PathBuf)], stays: bool) { let worn = state.looks.lock().unwrap().follow(pairs, stays); again(state, worn) }
fn again(state: &App, worn: Vec<looks::Worn>) {
    if !os::FORGETS { return }
    for (path, drawn) in worn { if let Some(drawn) = drawn { let _ = os::wear(&path, Some(&state.data.join("icons").join(drawn))); } }
}

#[tauri::command(async)]
fn rename(state: State<App>, path: PathBuf, name: String) -> Reply<PathBuf> {
    free(&state, std::slice::from_ref(&path))?;
    let to = files::rename(&path, &name).map_err(words)?;
    follow(&state, &[(path, to.clone())], false);
    Ok(to)
}
#[tauri::command(async)]
fn move_to(state: State<App>, paths: Vec<PathBuf>, to: PathBuf) -> Reply<Done> {
    free(&state, &paths)?;
    let done = files::move_to(&paths, &to);
    follow(&state, &done.pairs, false);
    Ok(done)
}
#[tauri::command(async)]
fn copy(state: State<App>, paths: Vec<PathBuf>, to: PathBuf) -> Done {
    let done = files::copy(&paths, &to);
    follow(&state, &done.pairs, true);
    done
}
#[tauri::command(async)]
fn put_back(state: State<App>, pairs: Vec<(PathBuf, PathBuf)>) -> Reply<()> {
    let done = files::put_back(&pairs);
    follow(&state, &done.pairs, false);
    done.trouble.map_or(Ok(()), Err)
}
#[tauri::command(async)]
fn trash(state: State<App>, paths: Vec<PathBuf>) -> Reply<()> { free(&state, &paths)?; files::trash(&paths) }
#[tauri::command(async)]
fn restore(state: State<App>, paths: Vec<PathBuf>) -> Reply<()> {
    files::restore(&paths)?;
    let worn = state.looks.lock().unwrap().worn(&paths);
    again(&state, worn);
    Ok(())
}

#[tauri::command(async)]
fn hold(app: AppHandle, cut: bool, paths: Vec<PathBuf>) { os::hold(&app, cut, paths) }
#[tauri::command(async)]
fn held(app: AppHandle) -> Value { let (cut, paths) = os::held(&app); json!({ "cut": cut, "paths": paths }) }

#[tauri::command(async)]
fn wear(state: State<App>, path: PathBuf, look: Look, png: Option<String>) -> Reply<()> {
    let Some(png) = png else { state.looks.lock().unwrap().set(&path, look, None); return os::wear(&path, None).map_err(words) };
    let icons = state.data.join("icons");
    let _ = fs::create_dir_all(&icons);
    let png = BASE64_STANDARD.decode(png).map_err(|_| "That didn’t work.")?;
    // The same look is the same file, and a new look is a new one: systems remember icons by their file.
    let name: String = Sha256::digest(&png)[..10].iter().map(|b| format!("{b:02x}")).collect();
    state.looks.lock().unwrap().set(&path, look, Some(name.clone()));
    let file = icons.join(name);
    os::draw(&png, &file).and_then(|_| os::wear(&path, Some(&file))).map_err(words)
}

/// Takes things out of the window, to the desktop or into another program. Says what landed on the desktop.
#[tauri::command(async)]
fn pull(app: AppHandle, state: State<App>, paths: Vec<PathBuf>, png: Option<String>) -> Reply<Vec<(PathBuf, PathBuf)>> {
    free(&state, &paths)?;
    let was: Vec<_> = paths.iter().map(|p| (p.clone(), os::id(p))).collect();
    let (tell, hear) = mpsc::channel();
    let (handle, png) = (app.clone(), png.and_then(|p| BASE64_STANDARD.decode(p).ok()));
    app.run_on_main_thread(move || if let Some(window) = handle.get_webview_window("main") { os::pull(&window, paths, png, move || { let _ = tell.send(()); }) }).map_err(|_| "That didn’t work.")?;
    if hear.recv().is_err() { return Ok(vec![]) }
    let Some(desktop) = state.desktop() else { return Ok(vec![]) };
    let mut pairs = vec![];
    // The other program moves them when it wants to, so it gets a moment.
    for _ in 0..15 {
        pairs = was.iter().filter_map(|(from, id)| { let to = desktop.join(from.file_name()?); (to != *from && id.is_some() && os::id(&to) == *id).then(|| (from.clone(), to)) }).collect();
        if pairs.len() == was.len() { break }
        std::thread::sleep(Duration::from_millis(100));
    }
    follow(&state, &pairs, false);
    Ok(pairs)
}

/// Says when something in this folder changes, but not more than a few times a second.
#[tauri::command(async)]
fn watch(app: AppHandle, state: State<App>, path: PathBuf) {
    *state.watcher.lock().unwrap() = None;
    *state.throw.here.lock().unwrap() = path.clone();
    if path.as_os_str().is_empty() { return }
    let (tell, hear) = mpsc::channel();
    let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| if event.is_ok_and(|e| !e.kind.is_access()) { let _ = tell.send(()); });
    let Ok(mut watcher) = watcher else { return };
    if watcher.watch(&path, RecursiveMode::NonRecursive).is_err() { return }
    *state.watcher.lock().unwrap() = Some(watcher);
    std::thread::spawn(move || while hear.recv().is_ok() {
        let from = Instant::now();
        while from.elapsed() < Duration::from_millis(900) && hear.recv_timeout(Duration::from_millis(160)).is_ok() {}
        let _ = app.emit_to("main", "changed", &path);
    });
}

/// The version that is newer than this one, if there is one.
#[tauri::command]
async fn newest() -> Reply<Option<String>> { Ok(update::newer().await?.map(|n| n.version)) }

/// Brings the newest version and puts it where this one is. It runs from the next start on.
#[tauri::command]
async fn renew(app: AppHandle, state: State<'_, App>) -> Reply<()> {
    let new = update::newer().await?.ok_or("You have the newest.")?;
    let file = update::bring(&new, |far| { let _ = app.emit_to("main", "far", far); }).await?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    update::swap(&exe, &file)?;
    // From now on this one goes by another name, so remember the right one.
    *state.next.lock().unwrap() = Some(exe);
    Ok(())
}

/// Makes room for the version that was just put in place. It opens exactly where this one stands.
#[tauri::command]
fn reopen(app: AppHandle, state: State<App>) -> Reply<()> {
    let Some(exe) = state.next.lock().unwrap().clone() else { return Ok(()) };
    let spot = app.get_webview_window("main").and_then(|w| { let (at, size) = (w.outer_position().ok()?, w.inner_size().ok()?); Some((at.x, at.y, size.width, size.height, w.is_maximized().unwrap_or(false))) }).unwrap_or_default();
    std::process::Command::new(exe).arg(update::flag(spot)).env("MANILLA_AFTER", std::process::id().to_string()).spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn shown(app: AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    let _ = window.show(); let _ = window.set_focus();
    if update::spot(std::env::args()).is_some() { std::thread::spawn(move || { std::thread::sleep(Duration::from_secs(2)); let _ = window.set_background_color(Some(BLACK)); }); }
}
const BLACK: tauri::window::Color = tauri::window::Color(0, 0, 0, 255);
/// The last color of an update, `LAST` in mark.js. The new version starts in it.
const FRESH: tauri::window::Color = tauri::window::Color(249, 118, 160, 255);

/// A folder somebody asked for by starting the app with it.
fn wanted(args: impl IntoIterator<Item = String>, from: &Path) -> Option<PathBuf> {
    let path = from.join(args.into_iter().nth(1).filter(|a| !a.starts_with("--"))?);
    let path = if path.is_dir() { path } else { path.parent()?.to_path_buf() };
    path.is_dir().then_some(path)
}

/// Lets the tests on Linux look inside the page. Windows has this built in. Never in the app we ship.
#[cfg(all(feature = "driven", unix))]
fn driven(app: AppHandle) {
    use std::{io::{Read, Write}, net::TcpListener};
    let door = TcpListener::bind("127.0.0.1:9222").expect("the test needs port 9222");
    for mut line in door.incoming().flatten() {
        let mut code = String::new();
        let _ = line.read_to_string(&mut code);
        let mut answer = String::from("null");
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.eval(format!("window.said=null;(async()=>{{{code}\n}})().then(v=>{{window.said={{ok:v??null}}}},e=>{{window.said={{error:String(e)}}}})"));
            for _ in 0..400 {
                let (send, hear) = mpsc::channel();
                let _ = window.eval_with_callback("window.said", move |said| { let _ = send.send(said); });
                answer = hear.recv_timeout(Duration::from_secs(3)).unwrap_or_default();
                if answer.starts_with('{') { break }
                std::thread::sleep(Duration::from_millis(20));
            }
        }
        let _ = line.write_all(answer.as_bytes());
    }
}

fn main() {
    // Started by an AI app: then it only passes on what that one wants.
    if std::env::args().nth(1).as_deref() == Some("--mcp") { return drawer::bridge() }
    update::clean_up();
    os::prepare();
    let busy = std::sync::Arc::new(tokio::sync::Semaphore::new(std::thread::available_parallelism().map_or(2, |n| (n.get() / 2).clamp(2, 6))));
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, from| {
            if let Some(window) = app.get_webview_window("main") { let _ = window.unminimize(); let _ = window.set_focus(); }
            if let Some(path) = wanted(args, Path::new(&from)) { let _ = app.emit_to("main", "go", path); }
        }))
        .register_asynchronous_uri_scheme_protocol("thumb", move |context, request, answer| {
            let (app, busy) = (context.app_handle().clone(), busy.clone());
            let path = request.uri().path().trim_start_matches('/').to_owned();
            tauri::async_runtime::spawn(async move {
                let _turn = busy.acquire_owned().await;
                let made = tauri::async_runtime::spawn_blocking(move || {
                    let cache = app.path().app_cache_dir().ok()?.join("small");
                    fs::create_dir_all(&cache).ok()?;
                    thumbs::small(Path::new(&unescape(&path)), &cache)
                }).await.ok().flatten();
                let reply = match made {
                    Some(bytes) => Response::builder().header("content-type", thumbs::kind(&bytes)).header("cache-control", "max-age=31536000, immutable").body(bytes),
                    None => Response::builder().status(404).body(vec![]),
                };
                if let Ok(reply) = reply { answer.respond(reply) }
            });
        })
        .invoke_handler(tauri::generate_handler![start, set, list, peek, lines, find, open, make, rename, move_to, copy, put_back, trash, restore, hold, held, wear, pull, watch, shown, newest, renew, reopen, drawer::drawer, drawer::drawer_undo, drawer::drawn, account::sign_in, account::sign_in_stop, account::sign_out, throw::throw_state, throw::throw_meet, throw::throw_at, throw::throw_same, throw::throw_to, throw::throw_back, throw::throw_forget])
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            fs::create_dir_all(&data)?;
            let settings = fs::read(data.join("settings.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()).filter(Value::is_object).unwrap_or_else(|| json!({}));
            let portuguese = os::portuguese();
            let open = wanted(std::env::args(), &std::env::current_dir().unwrap_or_default());
            app.manage(App { settings: Mutex::new(settings), open: Mutex::new(open), portuguese, ..App::bare(data, places(portuguese)) });
            let mut args = String::from("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-networking");
            if cfg!(feature = "driven") { args += " --remote-debugging-port=9222 --remote-allow-origins=*" }
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Manilla").inner_size(1180.0, 760.0).min_inner_size(560.0, 460.0).center().visible(false)
                .decorations(false).shadow(true).background_color(if update::spot(std::env::args()).is_some() { FRESH } else { BLACK })
                .additional_browser_args(&args)
                .on_navigation(|url| url.host_str() == Some("tauri.localhost") || url.scheme() == "tauri")
                .build()?;
            if let Some((x, y, w, h, full)) = update::spot(std::env::args()).filter(|s| s.2 > 200 && s.3 > 200) {
                let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
                let _ = window.set_size(tauri::PhysicalSize::new(w, h));
                if full { let _ = window.maximize(); }
            }
            os::ready(&window);
            if app.state::<App>().settings.lock().unwrap()["drawer"] == true { if app.state::<App>().account.name().is_some() { let _ = drawer::listen(app.handle()); } else { drawer::close(app.handle()) } }
            tauri::async_runtime::spawn(account::check(app.handle().clone()));
            { let handle = app.handle().clone(); std::thread::spawn(move || throw::seek(handle)); }
            #[cfg(all(feature = "driven", unix))]
            { let handle = app.handle().clone(); std::thread::spawn(move || driven(handle)); }
            if let Ok(cache) = app.path().app_cache_dir() { std::thread::spawn(move || thumbs::tidy(&cache.join("small"))); }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Manilla could not start");
}

/// "%20" and its friends, back to what they were.
fn unescape(text: &str) -> String {
    let (bytes, mut out, mut i) = (text.as_bytes(), vec![], 0);
    while i < bytes.len() {
        let hex = (bytes[i] == b'%').then(|| text.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten();
        out.push(hex.unwrap_or(bytes[i]));
        i += if hex.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn unescapes() { assert_eq!((unescape("%2Fa%20b%C3%A9%").as_str(), unescape("%zz%4").as_str()), ("/a bé%", "%zz%4")) }
    #[test]
    fn your_look_wins() {
        let place = Place { name: String::new(), path: PathBuf::new(), look: Look { icon: Some("a".into()), color: Some([1.0; 3]) } };
        assert_eq!(dressed(None, Some(&place)), Some(place.look.clone()));
        assert_eq!(dressed(Some(Look::default()), Some(&place)), Some(Look { icon: Some("a".into()), color: None }));
        assert_eq!(dressed(None, None), None);
    }
}

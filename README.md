<img src=".github/images/manilla.svg" width="100%" alt="Manilla. A wall of grey folders turns into color, and every folder gets its own icon.">

<div align="center">

# Your files, in color.

[Try it on the website](https://dotmoon.vercel.app/manilla) · Made by [DotMoon](https://dotmoon.vercel.app)

[Download for Windows](https://github.com/dotmoonAI/manila/releases/latest/download/Manilla.exe) · [Download for Android](https://github.com/dotmoonAI/manila/releases/latest/download/Manilla.apk)

</div>

<br>

<img src=".github/images/face.svg" width="100%" alt="Type beach and the folder wears an umbrella. Type music and it wears notes. Type cat and it wears a cat.">

Every folder can have its own color and its own icon. Type what it's for and pick a face, or use any emoji. Run your hand over the colors and the whole window changes with you.

Everything else is what you know: drag, drop, copy, rename, find. <kbd>Ctrl</kbd> <kbd>Z</kbd> takes it back.

With Manilla on your phone too, you can throw things over. Press the **M** and then **throw** on both, once. From then on, pick something up and flick it: to the right on your computer, up on your phone. It goes straight there over the same Wi-Fi or a cable with USB tethering, locked, with no server in between.

<br>

<img src=".github/images/tidy.svg" width="100%" alt="Photos, music and papers fly into three folders, each with its own color and icon.">

Or let the AI you already use tidy up. It works right there in the window: you watch your files fly into their new folders, and you can undo all of it.

It is off until you turn it on. Click the **M** at the top right, sign in with your DotMoon account, copy what it gives you, and paste it where your AI app keeps its MCP servers.

| Your AI can | It can't |
| :-- | :-- |
| look into your own folders | touch hidden files, or anything outside your folders |
| make, move, copy, rename and dress | delete for good. What it throws away waits in the recycle bin |

Everything else works without an account. Manilla sends your files nowhere. The AI you connect sees the folders and files it opens, so what happens with those is up to that AI's own rules.

<br>

## The first time

Manilla is too new for Windows to know it. If a blue window says "Windows protected your PC", click **More info**, then **Run anyway**. Only do this with a Manilla from here or from [the website](https://dotmoon.vercel.app/manilla).

On Android 11 or newer, open the file you downloaded. Android asks if your browser may install apps: allow it once. Then Manilla asks if it may see your files, because that is what it is for.

## Inside

The app is Rust, the window is plain JavaScript, and every folder is drawn by hand in code. The icons are [Phosphor](https://phosphoricons.com).

```bash
cargo run
```

Every change is tested by a script that opens the real app, drags real files around, and looks at where they landed.

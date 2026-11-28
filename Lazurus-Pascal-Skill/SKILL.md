---
name: lazarus-human-editable-app
description: >-
  Use this when building any Lazarus (Free Pascal) desktop program: keeps it
  human-editable, with every visual command in an action, a main menu, a status
  bar, a tray icon and a confirm-before-exit prompt.
---
Use this as the base for any Lazarus (Free Pascal) desktop program. App-specific prompts, like a backup program, sit on top of it.

## Rules

1. **Always human-editable.** Every file and process in the program must be something a person can open and modify: readable `.pas` units, `.lfm` forms, `.lpi`/`.lpr` project files, and plain-text settings (INI, JSON or XML). No hidden generated blobs or opaque binary config.
2. **Actions for every visual command.** Put a `TActionList` on the main form. All code for commands goes in action items (`OnExecute`, plus `OnUpdate` for enabling and checking), never directly in a button or menu click handler. Link each action to the main menu, buttons, speed buttons, dialogs and right-click (popup) menus through the `Action` property, so wiring a new control takes one property.
3. **Main menu.** A `TMainMenu` whose items are bound to actions.
4. **Status bar.** A `TStatusBar` with panels showing key states such as Insert, Caps Lock and Num Lock, refreshed on a timer or key events.
5. **System tray.** Use `TTrayIcon` so the app can minimize to and run from the tray, with a tray popup menu bound to the same actions.
6. **Confirm before exit.** Handle `OnCloseQuery` and always ask before quitting, especially when scheduled work is pending.
7. **Clear structure.** Keep forms, business logic and settings in separate units with plain names so a person can find and change each part.
8. **Common UI pieces.** Use glyph speed buttons (`TSpeedButton`) for add and remove arrows, drag and drop between lists, and standard dialogs, all routed through actions.
9. **Custom application icon in the binary.** Provide a multi-resolution 32-bit DIB Windows `.ico` (16×16 through 128×128) compiled into the project's `.res` (`{$R *.res}`) so the icon appears in Windows File Explorer, taskbar, title bar, and system tray.
10. **Runtime INI persistence for layout.** Save and restore window location (clamped to the active monitor work area so it never opens off-screen), normal vs. maximized state (tracking normal bounds via `OnChangeBounds`), active tabs, and all draggable splitter/panel positions in a plain-text `.ini` file next to the program.
11. **Full, compatible Dark Mode.** Include a toggleable Dark Mode routed through a `TAction` (in **View** and the tray menu) and persisted in `.ini`. Apply Windows 10/11 dark title bars (`dwmapi.dll` `DwmSetWindowAttribute`), dark scrollbars and ListView headers (`uxtheme.dll` `SetWindowTheme`), contrast-lifted syntax/text highlight colors, and `OnCustomDrawItem`/`OnCustomDrawSubItem` (disabling `tvoThemedDraw` in dark mode) on `TTreeView` and `TListView` so node and row text always stays readable.
12. **High performance throughout.** Wrap bulk `TTreeView`/`TListView` updates in `BeginUpdate`/`EndUpdate`, wrap theme/layout switches in `DisableAlign`/`EnableAlign`, and cache timer-driven UI values (such as status-bar lock states) so controls only repaint when values actually change.
13. **Security and privacy sweep before pushing.** Exclude binaries, build outputs (`lib/`, `backup/`), session files (`.lps`), and user-state `.ini` files in `.gitignore`. Before pushing, sweep all tracked files for secrets, tokens, emails, machine names, and local filesystem paths—always sanitize local paths (e.g., `C:\Users\...`, `AppData\...`) out of build logs.

## Checklist before handing off

- The project opens and builds in the Lazarus IDE with no manual fixes.
- Every menu item, button and popup item has an `Action` set.
- Settings and window/splitter positions are saved in plain-text files next to the program and restored cleanly at runtime.
- Exit asks for confirmation, the tray icon works, and the custom `.ico` is embedded in the `.exe`.
- Dark Mode renders cleanly across every control (including `TTreeView` nodes and `TListView` rows/headers).
- A security/privacy sweep confirms no secrets, personal data, or local machine paths are tracked in git.

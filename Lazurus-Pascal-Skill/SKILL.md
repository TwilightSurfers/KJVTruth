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

## Checklist before handing off

- The project opens and builds in the Lazarus IDE with no manual fixes.
- Every menu item, button and popup item has an `Action` set.
- Settings are in a plain-text file next to the program.
- Exit asks for confirmation, and the tray icon works.

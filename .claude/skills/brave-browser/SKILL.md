---
name: brave-browser
description: |
  Use this skill to control and inspect the Brave browser. Use for:
  web browsing, taking screenshots, clicking elements, filling forms,
  navigating pages, inspecting network requests, reading page content,
  web automation, UI testing, or any task involving browser interaction.
  Assigned agent: 麥拉倫 (McLaren Racing) for default agent set;
  Zak (Rapid Response Unit) for corse-dispatch agent set.
  Triggers: "open browser", "go to URL", "take screenshot", "browse",
  "click on", "fill form", "navigate to", "check website", "test UI",
  "inspect page", "web automation", "開瀏覽器", "截圖", "瀏覽",
  "打開網站", "網頁", "UI 測試", "自動化操作".
version: "1.0.0"
allowed-tools: mcp__chrome-devtools__navigate_page mcp__chrome-devtools__take_screenshot mcp__chrome-devtools__take_snapshot mcp__chrome-devtools__click mcp__chrome-devtools__fill mcp__chrome-devtools__fill_form mcp__chrome-devtools__type_text mcp__chrome-devtools__press_key mcp__chrome-devtools__list_pages mcp__chrome-devtools__new_page mcp__chrome-devtools__close_page mcp__chrome-devtools__select_page mcp__chrome-devtools__wait_for mcp__chrome-devtools__hover mcp__chrome-devtools__drag mcp__chrome-devtools__evaluate_script mcp__chrome-devtools__list_network_requests mcp__chrome-devtools__get_network_request mcp__chrome-devtools__list_console_messages mcp__chrome-devtools__get_console_message mcp__chrome-devtools__handle_dialog mcp__chrome-devtools__upload_file mcp__chrome-devtools__resize_page mcp__chrome-devtools__emulate
metadata:
  short-description: Control Brave browser — navigate, click, screenshot, automate
  version: "1.0.0"
---

# Brave Browser Skill

Control and inspect the Brave browser using Chrome DevTools Protocol (CDP).

## When to Use

- Browse to URLs and interact with web pages
- Take screenshots of pages or specific elements
- Fill forms, click buttons, automate UI workflows
- Inspect network requests and console logs
- Test web UIs and debug frontend issues
- Web scraping or reading page content

## Core Workflow

### 1. Navigate to a page
```
navigate_page → url: "https://example.com"
```

### 2. Take a snapshot (accessibility tree) to understand page structure
```
take_snapshot → get UIDs for interactive elements
```

### 3. Interact with elements using UIDs from snapshot
```
click → uid: "element-uid"
fill → uid: "input-uid", value: "text"
```

### 4. Take screenshot to verify result
```
take_screenshot
```

## Key Guidelines

- **Always use `take_snapshot` before interacting** — it gives element UIDs needed for click/fill
- **Prefer `take_snapshot` over `take_screenshot`** for understanding page structure (faster, less tokens)
- **Use `wait_for`** after navigation or actions that trigger page changes
- **Use `evaluate_script`** for complex DOM queries or JS execution
- **Multi-tab**: use `list_pages` to see open tabs, `select_page` to switch, `new_page` to open a new tab

## Common Patterns

### Open a URL and screenshot
```
1. navigate_page → type: "url", url: "https://..."
2. take_screenshot
```

### Fill and submit a form
```
1. navigate_page → url
2. take_snapshot → get input UIDs
3. fill_form → [{uid, value}, ...]
4. click → submit button UID
5. wait_for → ["Success", "Thank you"]
```

### Read page content
```
1. navigate_page → url
2. take_snapshot → verbose: true
```

### Debug network issues
```
1. navigate_page → url
2. list_network_requests → filter by resourceTypes
3. get_network_request → reqid for details
```

## Notes

- Brave launches as a controlled instance (separate from your personal Brave profile)
- To connect to your **running** Brave with your actual session, start Brave with:
  ```
  /Applications/Brave\ Browser.app/Contents/MacOS/Brave\ Browser \
    --remote-debugging-port=9222 \
    --user-data-dir=/tmp/brave-debug-profile
  ```
  Then configure `--browserUrl=http://127.0.0.1:9222` in the MCP settings.

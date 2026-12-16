# Wave 3B · EX07 · M2.10

Base 7e87e6f. This change uses the existing locale store and typed catalogs on the employee request catalog, records, history, draft editor, form fields, attachments and notifications. It preserves tenant-provided labels, entered data, event content and server validation messages. Workspace search, calendar and task navigation already use the locale provider.

The records filter supports keyboard navigation and wrapping. Draft actions leave space for the bottom safe area. The notification panel fits short viewports, closes on focus leaving the panel and returns focus on Escape. Notification time labels and record dates follow the selected locale.

The request picker CI suite exercises both languages, unsaved input, role restrictions, keyboard navigation and 390, 768, 1366 and 1920 px. The request-picker-viewports artifact includes English record screenshots at each width. The PR records the tested commit, gate results and any limitations. No changes to API, grants, signing, storage or deployment.

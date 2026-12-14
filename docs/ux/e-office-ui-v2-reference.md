# E-Office V2 — approved dashboard visual reference
Status: Owner selected the generated Vietnamese dashboard direction on 2026-12-14. This approval covers visual direction and prototype recreation, not actual rollout, every future screen or runtime capability. Baseline 7f5f4697dc671b520df60c07c0e3968e3b83c9ae. Current production UI contract remains binding until scoped V2 implementation approval.
 
## Reference decomposition (1648×928 concept image)
| Region | Reference anatomy | Implementation contract |
|---|---|---|
| Shell | 270px light blue-slate sidebar, 70px header, main canvas | sticky sidebar/header, desktop grid; collapsed mobile navigation, no viewport overflow |
| Brand | blue layered geometric mark + E-Office V2 | inline vector in prototype; final brand asset pending |
| Sidebar | task-first links, expandable Studio and Quản trị, tenant switcher at bottom | role-derived visibility in production; no menu as authority |
| Header | global search, notification, help, application launcher, user avatar | scoped search; local prototype search screens only; keyboard Ctrl/Cmd+K, Escape |
| Hero | greeting, prioritized counts, faint building illustration | text-first, SVG decorative city; counts scoped in production |
| Quick actions | five balanced cards, pastel icon tiles | one clear create entry; actual method depends on backend type policy |
| Task list | 3 tabs, title/ref/department, priority/deadline and outline CTA | actual active task authorization, scoped counts; no priority claim from placeholder |
| Timeline | done green, active blue, pending outline, vertical connectors | current runtime snapshot only; no user-selected runtime branch |
| Right rail | calendar + recent notifications | calendar later M11; prototype dates/events synthetic; real notifications scoped |
| Bottom | frequent apps and AI assistant input | app access filtered; AI read/advisory/draft only; no hidden execution |
 
## Tokens (prototype baseline)
Primary #245CF4, active #E8EFFF, ink #111827, secondary #69758B, border #E1E7F1, canvas #F6F8FC, white #FFFFFF. Semantic success #1EB76D, urgent #D53F4B, priority #C36C0A; pastel violet/mint/sky/rose icon surfaces. Inter/system fallback. Body 14px, greeting 30px, section 19px, metadata 11–12px. 8–18px gap/padding; cards 14px radius, buttons 7–9px, restrained shadow. Use semantic status label as well as color.
 
## Component decomposition for implementation
AppShell -> SidebarNav (Workspace links, StudioGroup, AdminGroup, TenantSwitcher) + TopBar (GlobalSearch, NotificationMenu, Help, AppLauncher, UserMenu) + WorkspaceHome. WorkspaceHome -> GreetingHero, QuickActionGrid, TaskInboxCard (TaskTabs, TaskRow, PriorityChip, Deadline, Action), RequestTimelineCard (StepMarker, StepDetails), CalendarCard, NotificationCard, FavoriteAppsCard, AssistantCard. Build shared components from existing Radix/Lucide primitives; no new library merely to match the concept. Keep all task data server-authoritative; use existing query/auth transport until separate approved migration.
 
## Responsive and behavior
Reference at 1648×928; adapt at 1920/1366, tablet and 390×844. At narrower widths right rail stacks, task/timeline columns may stack; compact nav and accessible mobile zone/screen controls. Do not squeeze three columns at phone width. Empty/loading/error/denied/pending/stale states remain available in prototype review selector. Real implementation requires corresponding async states and role-aware navigation, permission tests, keyboard, screenshot comparison and UAT.
 
## Intentional differences
Dates and task data synthetic December 2026 instead of image's March 2025; initials avatar instead of generated face; decorative SVG approximates building art; calendar uses month grid rather than one-week strip; explicit planned-feature messages for Contract/Report/full Calendar and non-connected AI. Prototype keeps all 23 mock journeys. No production API/backend/database/route changes; no real sign, publish, tenant switch or AI execution. Image fidelity is a design target; actual desktop screenshot comparison and user review remain gates.

[Inner screen decomposition and interaction coverage](e-office-ui-v2-inner-screens.md) extends the selected visual direction to every prototype screen. This is not production approval.

[Mandatory control fidelity rules](e-office-ui-v2-controls.md): custom themed dropdown and shared component requirements, including open-state visual acceptance.

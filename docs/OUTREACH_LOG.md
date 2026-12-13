# Public outreach log

**Initial outreach evidence date:** 2026-07-30

**Last response audit:** 2026-09-27 (focused project-mail and GitHub search)

**Last code-PR audit:** 2026-09-06; **last publication audit:** 2026-09-02

**Targeted follow-ups** on September 27 and October 2 retain their original
evidence dates. The September introductions refer to web `0.4.0`.

On 2026-12-13, GitHub showed [awesome-i18n #59](https://github.com/oh-jon-paul/awesome-i18n/pull/59)
merged on September 17. [Chatbox #3865](https://github.com/chatboxai/chatbox/pull/3865)
and [Hermes #72508](https://github.com/NousResearch/hermes-agent/pull/72508)
were still open. These checks cover PR status only. No new messages were sent.

This log records public requests for review and bounded organizational
role-address outreach. Public routes are independently link-verifiable; email
sends are verifiable only in the sender's mailbox. Neither kind of submission
is an external audit, merge, pilot, adoption, deployment, or company
endorsement.

## Submission rules

- Search for existing reports and contribution policy before contacting a
  project.
- Use an existing canonical issue or discussion instead of creating a
  duplicate.
- Offer one host-specific renderer change, fixture, or pilot rather than asking
  a company to replace its entire bidi stack.
- Disclose that the author maintains BidiLens and never imply host endorsement.
- Keep logical source unchanged and explain host-specific limits, especially
  terminal shaping and non-public renderer source.
- Do not add BidiLens as a dependency when the host's language, runtime support,
  dependency policy, or existing renderer makes a smaller native patch safer.
- Prefer the project's public contribution channel. If a publicly listed
  organizational role address is also used, send one personalized routing
  request; never scrape personal addresses, BCC a list, or imply endorsement.
- Do not repeatedly bump a thread without new evidence or a maintainer request.

## Live submissions

| Project | Public route | State on evidence date | Scope and boundary |
|---|---|---|---|
| NousResearch Hermes Agent | [PR #72508](https://github.com/NousResearch/hermes-agent/pull/72508) | Open and mergeable; automated `hermes-sweeper` review recommended keeping it open with high salvageability; awaiting human maintainer review | Focused TUI implementation and tests. Uses Hermes's existing `bidi-js`, preserves the earlier test contributor's authorship, adds majority/tie/no-op coverage, and keeps an ASCII identity fast path. The focused 8-test suite, TypeScript check, Ink build, ESLint, Prettier, and diff check passed. The automated review rechecked current `main`, found the premise still present at the proposed renderer boundary, and reported no verified problem in the two-file diff. The host currently exposes no automated PR checks for this contribution, and automation is not maintainer approval. |
| Google Antigravity CLI | [feature request #693](https://github.com/google-antigravity/antigravity-cli/issues/693) | Open | The public repository exposes documentation/examples rather than the product renderer. The request supplies the failure fixture and policy, asks for the correct contribution path, and offers a focused patch. |
| Anthropic Claude Code | [comment on canonical RTL issue #76712](https://github.com/anthropics/claude-code/issues/76712#issuecomment-5088070430) | Closed by inactivity automation on 2026-09-05 | Adds the English-first/Persian-majority gap left by first-strong CSS, a per-block webview plan, composer guidance, and an offer to patch a public renderer boundary. No duplicate issue was opened; a fresh report requires a current reproduction. |
| OpenAI Codex app/extension | [comment on issue #21563](https://github.com/openai/codex/issues/21563#issuecomment-5088082477) | Parent issue open | Proposes a native render-boundary integration that does not patch application files or stored chats and distinguishes content direction from global layout. |
| OpenAI Codex CLI | [comment on issue #34871](https://github.com/openai/codex/issues/34871#issuecomment-5088082730) | Parent issue open | Separates bidi ordering from Arabic shaping and terminal capabilities. It offers the policy/corpus for a native Rust design rather than proposing a JavaScript dependency. |
| OpenAI Codex community | [Show and tell #35557](https://github.com/openai/codex/discussions/35557) | Open | Public technical introduction, package/corpus summary, current integration evidence, limitations, and request for renderer/i18n review. |
| Cline | [comment on feature discussion #12089](https://github.com/cline/cline/discussions/12089#discussioncomment-17793649) | Discussion open | Links the open renderer regression, supplies the mixed-content acceptance case, and offers a React/webview pilot or fixtures-only patch. |
| Cline VS Code webview | [PR #12724](https://github.com/cline/cline/pull/12724) | Open and mergeable on 2026-09-02; protected merge is blocked and maintainer review is required | Applies `@bidilens/markdown` at the existing React Markdown render boundary and adds Persian-majority, English-majority, and pure-English identity tests. Current head `62d84984e5cd281797ee6943f4b819e4ca069ed2` exposes two successful Socket checks and one skipped badge-stripping check; the earlier full host-test result is not a current-head CI claim. Maintainer review and host CI approval remain external gates. |
| Continue | [comment on issue #2767](https://github.com/continuedev/continue/issues/2767#issuecomment-5088124777) | Parent issue closed; reconsideration requested | Replaces the proposed global RTL rule with Auto/LTR/RTL policy and offers a focused GUI or fixtures-only patch. No new duplicate issue was created. |
| assistant-ui | [Show and tell #5211](https://github.com/assistant-ui/assistant-ui/discussions/5211) | Open | Distinguishes the project's completed logical-layout work from per-message mixed-content direction and offers a documented `@bidilens/react` streaming recipe, adapter, hook, or fixtures-only path. |
| AnythingLLM | [comment on canonical RTL issue #3430](https://github.com/Mintplex-Labs/anything-llm/issues/3430#issuecomment-5126056699) | Parent issue open | Supplies a per-block acceptance fixture and integration guidance. [BidiLens PR #57](https://github.com/CodeinScrubs/BidiLens/pull/57) addresses the Markdown-It 13/14/15 peer/type gap with packed cross-version evidence, but AnythingLLM's Node 18 floor still conflicts with BidiLens 0.3's Node 22.12 minimum; a native fixtures-only patch remains the non-regressive route unless that runtime boundary changes. |
| Vercel Streamdown | [PR #569](https://github.com/vercel/streamdown/pull/569) | Merged on 2026-08-14 after maintainer approval; no downstream adoption claim is inferred | Adds a dependency-free native rehype pass because Streamdown supports Node 18. It assigns direction per semantic block, keeps code LTR, uses content majority with a first-strong tie-breaker, preserves pure-LTR behavior, and included 985 passing package tests plus a production ESM/declaration build. The implementation is now upstream in Streamdown; this is host-integration evidence, not a claim that Vercel adopted BidiLens as a dependency. |
| Sentry | [feature request #120893](https://github.com/getsentry/sentry/issues/120893) | Open on the design-engineering backlog at low priority; a Sentry maintainer does not expect the BidiLens dependency to be adopted | Proposes content-aware behavior at Sentry's shared React Markdown renderer and Seer wrapper. After the maintainer noted Sentry's existing i18n tooling, the follow-up explicitly preferred a native/local implementation, offered fixtures only if requested, and committed not to bump the issue. This is backlog evidence, not dependency adoption. |
| PostHog | [feature request #75474](https://github.com/PostHog/posthog/issues/75474) | Open | Proposes per-block handling in `LemonMarkdown` and PostHog AI's already memoized `MarkdownMessage` blocks. The public feature tracker was used instead of the automated email's sales-demo form, which requires company, role, and monthly-active-user data and is not an appropriate open-source engineering route. |

The public endpoints above cover eleven project families and fourteen
repository-specific routes. Hermes and Cline contain focused host code, and
the Streamdown implementation in PR #569 merged on 2026-08-14; the remaining
routes are issue or discussion submissions. No downstream pilot or
production-adoption confirmation is claimed.

## Authenticated follow-up routes

| Project/channel | Current evidence | Action taken |
|---|---|---|
| JetBrains AI Assistant YouTrack | JetBrains support directed the proposal to the public AI Assistant tracker. A duplicate search found the directly matching, open, assigned [LLM-25407](https://youtrack.jetbrains.com/issue/LLM-25407/Arabic-RTL-Bidirectional-text-rendering-issue-in-Codex-input-field), so no duplicate was created. | Pending account authentication: add one implementation-focused comment with the English-first/Persian-majority fixture, BidiLens corpus and limitation links, and an offer of a scoped renderer patch. |
| Nous Research support | The automated receipt for the original proposal assigned reference `T-1645`, while Hermes PR #72508 remained open without human review. | Sent one short follow-up on 2026-08-13 pointing directly to the PR and asking for routing to the Hermes TUI maintainer. |
| n8n support | Senior support engineer Mo Hamdy confirmed the supported contribution route is an n8n Community feature request before any enhancement PR. He also confirmed that `@n8n/chat` uses Markdown-It without raw HTML and that a third-party dependency needs prior maintainer agreement. | A concise reply and [community proposal](outreach/N8N_COMMUNITY_PROPOSAL.md) are drafted, committing to a dependency-free-first approach: fixtures and a native renderer pattern, with BidiLens optional. Sending and posting remain pending explicit user confirmation. |

## Direct organizational outreach

On 2026-07-30, 50 individually addressed messages were sent to 50 unique,
publicly listed organizational role addresses. Each message had a unique
subject and body, named a relevant product or rendering surface, linked the
repository, made no adoption or endorsement claim, and asked for technical
review or routing. No BCC, scraped personal address, privacy/legal/security
inbox, attachment, tracking pixel, or automated follow-up was used.

Two original messages appeared in Sent but produced immediate delivery
failures: the Project Jupyter general list required Google Groups posting
permission, and the former Gradio administrative address was no longer
receiving mail. Neither was counted as delivered. Transparent replacements
were sent to Jupyter's officially documented Community Building Working Group
address, which is open for public posting, and to the team address in Gradio's
current project metadata. The final failure audit found no additional immediate
failure. This does not prove inbox placement, human review, or delivery after
the audit window. Several automated acknowledgements arrived, but no
acknowledgement is recorded as maintainer review or adoption.

### Response audit (2026-08-01)

The outreach inbox was reviewed after the initial delivery window. Replies were
classified before responding so automated receipts, closed support threads,
unmonitored addresses, and delivery failures did not receive follow-up mail.

| Project/channel | Response | Action taken |
|---|---|---|
| Jupyter Community Building | A community maintainer welcomed the project and directed the proposal to Jupyter Zulip, suggesting `#jupyterlab` or `#ask-anything`. | Replied with a fixtures-first plan for Markdown and rich output and accepted the public-channel handoff. |
| Zulip | The customer-experience lead identified [issue #39511](https://github.com/zulip/zulip/issues/39511) and the existing `#issues` topic for mixed LTR/RTL messages. | Replied that the issue directly overlaps the proposal, clarified the per-paragraph and inline-isolation scope, and committed to continue with small before/after fixtures in the public topic. |
| Zed | A Zed representative confirmed that more RTL support is useful but stated that a non-Rust dependency is a non-starter. | The original reply accurately disclosed that no Rust port existed at that time. After [native Rust core PR #31](https://github.com/CodeinScrubs/BidiLens/pull/31) merged, a focused follow-up supplied the source-only status, 928-case/207-isolation evidence, Rust 1.85 target, and final Linux/macOS/Windows CI result. No response to that follow-up, Zed integration, or adoption is claimed. |
| Ollama | The support AI requested product feedback in problem/current-behavior/expected-behavior form. After receiving that clarification, it confirmed the submission contains the information its team uses for feature review and made no timeline or adoption commitment. | Sent one structured clarification with the repository and regression-corpus context; stopped after the automated confirmation to avoid an AI-response loop. |
| n8n | Senior support engineer Mo Hamdy replied with the public feature-request route and renderer constraints: Markdown-It, no raw HTML, and prior maintainer agreement before adding a dependency. | Prepared a human reply and a narrower community proposal strategy that leads with fixtures and a native renderer change. BidiLens PR #57 independently adds verified Markdown-It 13/14/15 compatibility, but it is not presented as a dependency mandate. |
| Nous Research | An automated receipt assigned support reference `T-1645` and promised a later follow-up. | After no human response arrived, sent one short follow-up on 2026-08-13 that points directly to Hermes PR #72508 and asks for routing to the TUI maintainer. The public PR remains the primary technical channel. |
| JetBrains and Sentry | These responses routed the proposal to public trackers. | The resulting tracker evidence is recorded above; no redundant support-email reply was sent. |
| PostHog | An automated response identified an unmonitored inbox and linked support and sales-oriented routes that were unsuitable for an open-source engineering proposal. | No email reply was sent. The public feature request recorded above was opened independently. |
| Cohere, Supabase, Microsoft, and delivery systems | The messages were acknowledgements, account-verification instructions, unmonitored-address notices, or delivery failures. | No reply was sent because none represented maintainer review or an actionable technical question. |

These responses are routing evidence, not adoption evidence. Streamdown's
native implementation is the one recorded upstream merge; no organization
has approved a BidiLens dependency or confirmed a production rollout.

### Response audit (2026-08-13)

The same outreach threads were checked again before any follow-up. No additional
human reply was found after the previously recorded Jupyter, Zulip, and Zed
exchanges. Automated receipts and support routing messages are not counted as
human review.

| Project/channel | New evidence | Action on the evidence date |
|---|---|---|
| Sentry | A design-engineering maintainer placed the behavior on the team's low-priority backlog, said Sentry already has i18n tooling, and did not expect to adopt the BidiLens dependency. | Replied once that the behavior is the request, not a dependency mandate; preferred a native/local implementation; offered a small fixture if requested; and committed not to bump the issue. |
| Cline | PR #12724 had become conflicting with current upstream. After a narrow rebase, only the lockfile required regeneration; the component, package manifest, and regression tests applied cleanly. The current GitHub state is again marked conflicting/dirty, although its hosted checks remain green. | The prior rebase and CI evidence are preserved. No further force-push is planned without a maintainer request or action-specific confirmation; no maintainer approval is claimed. |
| Nous Research | Support reference `T-1645` remains an automated receipt with no human follow-up. Separately, `hermes-sweeper` revalidated PR #72508 against current `main`, found no verified problem, and recommended keeping it open with high salvageability. | Kept the public PR as the primary technical channel and sent one short routing follow-up on 2026-08-13. Automation is not human review; no additional follow-up is planned without a reply. |
| n8n | Senior support engineer Mo Hamdy supplied an actionable public route and technical constraints on 2026-08-13. | Drafted a reply that follows his guidance and converted the Markdown-It 13 peer/type incompatibility into BidiLens PR #57 with a strict packed 13/14/15 gate. The reply and community post are not recorded as sent. |
| Jupyter, Zulip, Zed, Ollama, JetBrains, PostHog, Cohere, Supabase, Microsoft, and delivery systems | No new actionable human email response was found beyond the earlier audit. | No additional email was sent: these threads were already handled, routed to public channels, automated-only, unmonitored, rejected, or delivery failures. |

The August 13 audit adds one maintainer backlog disposition and stronger hosted
CI/automation evidence. It does not, on its own, add a merge, downstream pilot,
production deployment, endorsement, or company adoption claim.

### Response audit (2026-08-23)

The project mailbox was checked again through 2026-08-23. No new human
maintainer reply or adoption decision was found after the August 13 audit. The
following status is current:

| Project/channel | Current evidence | Action on the evidence date |
|---|---|---|
| Jupyter Community Building | Matt Fisher's latest message remains the August 3 handoff to Jupyter Zulip; the thread contains no newer technical response. | No new email was sent. The next valid route remains a focused public topic in `#jupyterlab` or `#ask-anything` with the screenshot-derived fixtures. |
| Zulip | Emily Sutherlin's latest reply still points to issue [#39511](https://github.com/zulip/zulip/issues/39511) and its existing `#issues` topic. | No duplicate issue or reminder was posted. The previously stated fixtures-first plan remains the appropriate next step. |
| Ollama | The latest response is an automated support confirmation that the problem/current-behavior/expected-behavior format is useful; it makes no timeline or adoption promise. | No further reply was sent; the automated loop was intentionally stopped. |
| n8n | Mo Hamdy's August 13 guidance remains the only actionable maintainer-routing response: open a Community feature request first, lead with a native/dependency-free proposal, and keep raw HTML disabled. | The reply and [community proposal](outreach/N8N_COMMUNITY_PROPOSAL.md) remain drafts. Nothing was posted or sent during this audit. |
| JetBrains, Sentry, Zed, Nous Research, Expo, Microsoft, and other role-address threads | The latest messages are routing instructions, automated acknowledgements, or unmonitored-address notices; none is a maintainer approval or merge decision. | No unsolicited follow-up was sent. Public tracker/PR routes remain the source of truth. |
| Account/security notifications | Recent Google/Anthropic messages concern sign-in or account-data sharing, not BidiLens review. | No security links were followed and no account settings were changed. |
| Public PR status | Vercel Streamdown PR #569 is merged; Hermes PR #72508 remains open with no human review; Cline PR #12724 is open but currently conflicting/dirty despite green hosted checks. | Updated this log from the live GitHub state; no external PR was edited or force-pushed during the audit. |

This audit is an inbox snapshot, not proof of delivery, reading, or product
adoption. Existing drafts were preserved. Any public forum post, tracker
comment, or email reply still requires an action-specific confirmation at the
time it would be sent.

### Response and release audit (2026-08-24, historical snapshot)

The signed-in project mailbox was checked through August 24, 2026. No new
human maintainer reply, review decision, or adoption confirmation was found
after the August 13 responses. The only project-adjacent messages after
August 22 were Google account-data notices for Claude and opencode.ai; no
security links were followed and no account settings were changed.

The BidiLens host-integration work is tracked in [PR #57](https://github.com/CodeinScrubs/BidiLens/pull/57). The source behavior reviewed in this audit is committed in `8386684`, including the Unicode paragraph-boundary alignment; later documentation-only commits did not alter that behavior. At the time of this snapshot:

- the PR is open and remains a draft for maintainer review;
- the branch is mergeable and the protected status is clean;
- all required CI and CodeQL jobs pass, including Rust formatting, tests, the
  Android and Apple gates, Windows, three-browser visual checks, packed Node
  consumers, dependency audit, and Markdown-It 13/14/15 compatibility;
- the stale protected status context was corrected from the old 13/14 label to
  the current 13/14/15 compatibility check, without changing source-branch
  review requirements.

External status is unchanged: Hermes PR #72508 is open without a human review
decision, Cline PR #12724 remains open and conflicting/dirty with review still
required, and Streamdown PR #569 remains the one recorded upstream merge. No
external PR was edited, force-pushed, merged, or commented on during this
audit. The current Markdown-It 15 compatibility target is supported by the
upstream 15.0.1 release; BidiLens continues to pin reproducible Unicode 17
data until Unicode 18 leaves its prepublication/beta period.

This audit is evidence of current checks and routing only. It does not prove
delivery, maintainer review, production deployment, or adoption.

### Response and release audit (2026-09-01)

The signed-in project mailbox was searched for BidiLens, bidirectional-text,
RTL, and contacted-organization replies after August 24. No new maintainer
reply, review decision, routing instruction, rejection, or adoption claim was
found. Account, newsletter, and product messages mentioning AI vendors were
not treated as project responses; no security link was followed, no message
was sent, and existing drafts were preserved.

The public routes were refreshed independently of email. Hermes PR #72508 is
still open without a human review or exposed status checks. Cline PR #12724 is
still open, review-required, and conflicting despite its previously successful
hosted checks. Streamdown PR #569 remains merged. The Antigravity, Claude Code,
and two Codex issues remain open without a new maintainer response to the
BidiLens proposals. No external issue, PR, discussion, or comment was changed
during this audit.

The local `0.3.1` candidate passed the complete static gate, all 30
Chromium/Firefox/WebKit tests, all 12 packed type-layout checks, the
Markdown-It 13.0.2/14.3.1/15.0.1 compatibility matrix, dependency audit,
CycloneDX validation, and workflow lint. GitHub-hosted results for any newer PR
head remain pending until that head is pushed; the live PR page is the
authoritative status source. These checks are engineering evidence, not proof
of downstream adoption or universal rendering correctness.

### Release completion update (2026-09-01)

After the mailbox/public-route snapshot above, the protected release sequence
completed without changing any external outreach thread:

- publication workflow
  [`33473857928`](https://github.com/CodeinScrubs/BidiLens/actions/runs/33473857928)
  published all 12 `@bidilens/*@0.3.1` packages through OIDC trusted
  publishing and verified their registry integrity;
- every package independently resolved as `latest@0.3.1` with SLSA provenance,
  and retained tarball SHA-256 values matched the publication manifest;
- annotated tag and immutable release
  [`v0.3.1`](https://github.com/CodeinScrubs/BidiLens/releases/tag/v0.3.1)
  were created at exact published commit
  `7bd93c83e43b91923e7f8cf6685264b433c662b8`, with all 12 tarballs, the
  manifest, and CycloneDX 1.7 SBOM attached;
- BidiLens [PR #57](https://github.com/CodeinScrubs/BidiLens/pull/57) passed all
  24 required contexts and merged as `5eb8595babcca4d53af7c6f9d859285a63f9e08f`.

This is release and repository-maintenance evidence only. Hermes and Cline
remain unmerged external submissions, Streamdown remains the one recorded
upstream merge, and no additional company adoption is claimed.

### 0.3.2 release completion update (2026-09-01)

The release-preparation PR [#72](https://github.com/CodeinScrubs/BidiLens/pull/72)
passed every required CI and CodeQL context and merged into protected `main` at
`97f4827a9683c343a92f4ff31f4fa1fc0a718e99`. Protected publication run
[`33508856274`](https://github.com/CodeinScrubs/BidiLens/actions/runs/33508856274)
published all twelve `@bidilens/*@0.3.2` packages through OIDC trusted
publishing. Independent checks confirmed `latest@0.3.2`, matching registry
integrity, SLSA provenance, and retained tarball SHA-256 values. The annotated
[`v0.3.2`](https://github.com/CodeinScrubs/BidiLens/releases/tag/v0.3.2)
release is immutable and retains all twelve tarballs, the release manifest, and
a CycloneDX 1.7 SBOM; GitHub asset digests match the retained files.

This update records release evidence only. External outreach threads were not
changed, and no adoption, endorsement, or universal-rendering claim is made.

### 0.3.3 and Android 0.1.2 completion update (2026-09-02)

The release preparation in [PR #79](https://github.com/CodeinScrubs/BidiLens/pull/79)
passed all 24 required CI/CodeQL contexts and merged as
`51dcd971efa5873a393b90cb6311c73f4315b8e8`. Protected npm run
[`33591632030`](https://github.com/CodeinScrubs/BidiLens/actions/runs/33591632030)
published all 12 `0.3.3` packages; protected Android run
[`33610612564`](https://github.com/CodeinScrubs/BidiLens/actions/runs/33610612564)
published all three signed `0.1.2` modules to Central. Independent public
consumers, retained/public artifact equality, npm provenance/signatures, and
Android signatures/checksums verified. Immutable releases
[`v0.3.3`](https://github.com/CodeinScrubs/BidiLens/releases/tag/v0.3.3) and
[`android-v0.1.2`](https://github.com/CodeinScrubs/BidiLens/releases/tag/android-v0.1.2)
retain the exact artifacts and evidence.

A separate live code-PR check found:

- Hermes #72508 is open and mergeable at
  `09c51fdd59d8d64a4fa901ac437200bcfc15bd54`; GitHub reports protected merge
  blocked, and no human approval is recorded.
- Cline #12724 is open, mergeable, and review-required at
  `62d84984e5cd281797ee6943f4b819e4ca069ed2`. Two Socket checks passed; the
  full host CI matrix is not evidenced on this head. Older conflicting/head
  status in the dated snapshots above remains historical, not current.
- Streamdown #569 remains merged at
  `7e824007a37d26f356f9fbb37d65db8e4cd12680` on 2026-08-14. This was a native
  implementation, not adoption of a BidiLens package dependency.

The publication check did not refresh other issue/discussion routes. A later
focused mailbox search on the same day used
`in:anywhere after:2026/08/31 {BidiLens bidirectional "mixed-direction" RTL LTR "T-1645"} -from:me`.
Its 36 matching messages were npm publication notices for the `0.3.1`, `0.3.2`,
and `0.3.3` package sets; no new maintainer reply requiring an answer was found
within that search. Existing drafts and account settings were left unchanged.
No external outreach thread was edited or bumped, and no email or reminder was
sent. Publication does not imply product adoption, company endorsement, or
universal rendering correctness.

## Response and contribution audit (2026-09-06)

The public repository had 10 stars and 1 fork at this check. GitHub's rolling
14-day traffic totals were 209 views (103 unique visitors) and 1,705 clones
(82 unique cloners). These windows roll forward and do not attribute traffic
to an email, article, integration, or individual user.

### Upstream outcomes

- [CoderAI PR #3](https://github.com/mohamadreza1368/coderAI/pull/3) merged on
  2026-09-04. It corrects native Unicode decimal-digit handling; it does not
  install a BidiLens dependency. Together with the previously merged
  [Streamdown #569](https://github.com/vercel/streamdown/pull/569), this makes
  two verified merged native contributions, not two product adoptions.
- [Hermes #101641](https://github.com/NousResearch/hermes-agent/pull/101641)
  was closed after checking a duplicate notice against the actual patch in
  the earlier [#101628](https://github.com/NousResearch/hermes-agent/pull/101628).
  Both address odd-level glyph mirroring. A
  [follow-up comment](https://github.com/NousResearch/hermes-agent/pull/101641#issuecomment-5558031724)
  preserves the extra regression-test offer and the visual-selection limitation.
  Our [issue #101606](https://github.com/NousResearch/hermes-agent/issues/101606)
  remains open and is linked by the earlier implementation. Neither PR was
  claimed as merged in this audit.
- Hermes #72508, Cline #12724, [Micky #6](https://github.com/xmannii/micky/pull/6),
  [awesome-i18n #59](https://github.com/oh-jon-paul/awesome-i18n/pull/59), and
  [awesome-webdesign-tools #110](https://github.com/nafasebra/awesome-webdesign-tools/pull/110)
  remain open. Cline's full host CI still
  needs maintainer approval; successful Socket checks are not a substitute.
- Claude Code #76712 was closed by inactivity automation. The checked Codex,
  Sentry, PostHog, Antigravity, OpenCowork, OpenChamber, and AnythingLLM routes
  had no new human response requiring an answer. No unchanged thread was bumped.

### Editorial and email follow-up

A focused Gmail search reviewed project-related responses after 2026-08-01,
excluding npm publication notifications and GitHub notifications where useful.
No unrelated personal conversation was intentionally opened.

- Replied in the existing Frontend Focus editorial thread with the new
  [mixed-direction text guide](MIXED_DIRECTION_TEXT.md). The guide starts with
  native HTML, includes before/after regression images and an executed package
  example, and explains inference and accessibility limits. This is an
  editorial submission, not an accepted feature or endorsement.
- Replaced and sent the pending n8n support draft with an accurate acknowledgment
  and a link to the [scoped proposal](outreach/N8N_COMMUNITY_PROPOSAL.md).
  Later in the same day's continuation, community sign-in became available.
  The feature proposal was submitted using the forum template; the forum
  confirmed **Post Needs Approval** and one pending post. There is no public
  topic URL, moderator approval, or n8n PR yet. No duplicate submission was made.
- Gmail showed **Message sent** for both replies. That confirms sender-side
  submission only, not delivery or reading. No new mass-email wave was sent.

### Repository maintenance

[PR #81](https://github.com/CodeinScrubs/BidiLens/pull/81) updates the private
development dependency override for `fast-uri` from 3.1.5 to 3.1.6, addressing
four high-severity advisories. The exact old override prevented Dependabot's
attempted updates. Local audit, 439 tests, the 932-case corpus reproducibility
check, package types, and all twelve packed-consumer release checks passed.
There is no public runtime behavior change or new package release in this work.

The first hosted Chromium job had a blank demo-page failure, while its other
nine cases and Firefox/WebKit passed. Twenty repeated local demo tests passed
unchanged. The hosted rerun of the same commit passed all ten Chromium cases,
and the CI workflow completed successfully. The cause is not established, and
these results must not be described as proving a fix for that intermittent
failure. All required checks subsequently passed, and PR #81 merged as
`265dab95af021bbe72f3a4e8dda31ba93528b71c`. GitHub marked all four alerts
(#13 through #16) fixed and returned zero open Dependabot alerts in the
follow-up check. No required gate was bypassed.

## Deliberate deferrals

| Project/channel | Decision | Reason |
|---|---|---|
| Google Gemini CLI | Do not submit a duplicate now | Maintainers closed [issue #25478](https://github.com/google-gemini/gemini-cli/issues/25478) after stating that they had no immediate plan to address it, then closed the associated unmerged [PR #25243](https://github.com/google-gemini/gemini-cli/pull/25243). Re-contact requires a reopened issue, changed policy, or materially new maintainer-requested evidence. |
| Archived repositories | Do not contact | An archived repository cannot accept a normal upstream implementation. Follow its active successor instead, after re-running policy and duplicate research. |
| Mass/BCC, private-person email, or direct messages | Not used | The email wave used separate, personalized messages to public organizational role addresses. Personal addresses, shared-recipient blasts, and private social messages remain out of scope. |
| Unrelated AI SDKs and model repositories | Not contacted | A model API without a message renderer is not an honest integration target. Contact begins only when a specific rendering boundary or conformance use is identified. |

## Follow-up protocol

1. Respond to maintainer questions with a minimal reproduction, benchmark,
   test, or smaller patch; do not answer with generic promotion.
2. For PRs #72508 and #12724, keep the branches available and rebase only
   when requested or when a real conflict appears. PR #569 is merged and needs
   no branch maintenance. Never force-push over review history without
   explaining why.
3. Do not post a reminder on an unchanged issue or discussion for at least 30
   days. A reminder must include new evidence, such as a released fix, host
   fixture, benchmark, or maintainer-requested implementation.
4. For role-address email, wait at least seven days and send at most one short,
   recipient-specific follow-up. Do not follow up after an opt-out, rejection,
   delivery failure, or route-specific automated instruction.
5. Respect a closure or explicit no-plan decision. Re-contact only after a
   relevant policy/state change.
6. Update this log when a maintainer responds, checks run, a PR changes state,
   or a pilot starts. Preserve old dates/status rather than rewriting history.

## Evidence vocabulary

- **Submitted:** the public URL exists.
- **Sent:** the sender's mailbox recorded the message; this is not proof of
  delivery, inbox placement, reading, or review.
- **Under review:** a maintainer or project automation has begun review/checks.
- **Merged:** the host repository merged the change.
- **Pilot:** the host confirms a bounded deployment with rollback and measured
  results.
- **Adopted:** the host confirms continued use in a released product.

Only the first state is evidenced for most routes above. Streamdown and CoderAI
have merged native contributions; Hermes and Cline remain submitted without
human maintainer approval. See the [adoption
strategy](ADOPTION.md), [limitations](LIMITATIONS.md), and [outreach
kit](OUTREACH.md) before describing this activity publicly.

## 2026-09-09: invited contribution and adoption follow-up

- **PersianLabs UI:** followed the maintainer's invitation on
  [issue #84](https://github.com/persianlabs/ui/issues/84) with
  [PR #95](https://github.com/persianlabs/ui/pull/95). The example composes
  existing Message/Bubble components with native paragraph direction and inline
  isolation; no BidiLens dependency or global behavior change is proposed.
  Local build, typecheck, MDX checks, and three-browser/narrow-width checks passed.
  Submitted is not merged or adopted; screen-reader/editor/system-clipboard
  validation is not claimed.
- **OpenAI Codex:** replied to the new Windows terminal report on
  [issue #34871](https://github.com/openai/codex/issues/34871#issuecomment-5603956086)
  with a focused distinction between logical source and terminal rendering, plus
  chunk-boundary, wrapping, selection, and renderer-specific test suggestions.
  This was technical follow-up, not a claim that a terminal integration is solved.
- **BidiLens onboarding:**
  [PR #90](https://github.com/CodeinScrubs/BidiLens/pull/90) shortens both README
  quick starts, adds native-versus-toolkit guidance and a documentation index,
  and asks an optional public-source discovery question on integration requests.
  No runtime telemetry is introduced; public demo changes still require deployment.
- **Maintenance:** hardening
  [PR #89](https://github.com/CodeinScrubs/BidiLens/pull/89) was marked ready after
  all 25 hosted checks passed. The separate AGP update
  [PR #86](https://github.com/CodeinScrubs/BidiLens/pull/86#issuecomment-5603956599)
  remains held: AGP 9.4.0 requires Gradle 9.6.0 or newer, while that branch uses
  9.5.1. Do not merge it based on unrelated green jobs.

The next priority is feedback on invited/reviewed contributions and bounded
integration pilots. Star counts and merged native patches are not evidence that
an upstream project adopted BidiLens as a dependency. Do not send duplicate
promotional issues or bump unchanged proposals.

## 2026-09-13: verified launch claims and targeted introductions

- **PersianLabs:** [PR #95](https://github.com/persianlabs/ui/pull/95) is now
  merged (September 9). This is a native example contribution, not adoption of
  BidiLens as a dependency.
- **Google ADK Web:** shared renderer-specific fixture ideas in
  [Show and tell #529](https://github.com/google/adk-web/discussions/529).
  No reproduced ADK defect or agent-runtime change is claimed.
- **Microsoft Agent Framework:** introduced client-side rendering cases in
  [Show and tell #8340](https://github.com/microsoft/agent-framework/discussions/8340),
  explicitly separating DevUI/custom clients from the Python/.NET backend.
- **Meta Lexical:** shared read-only consumer fixture ideas in
  [Show and tell #9165](https://github.com/facebook/lexical/discussions/9165),
  acknowledging existing direction work and avoiding editor DOM mutation.

All three introductions were checked for existing BidiLens discussions and read
back after publication. Submitted introductions are not maintainer approval,
pilots, endorsements, or package adoption. GitHub reported 10 stars at this check;
no new star attribution is established.

External AI launch drafts contained incorrect package/API names, licensing and
Rust publication claims, plus unverified performance and growth promises. Those
claims were not used. A fresh Chromium/Firefox/WebKit check confirmed that
appending Persian after `Hello` does not change `dir=auto` away from LTR, and
Persian-first RTL text can retain physical left alignment. This focused check is
not a full-platform validation. No bulk submission script or repeat email blast
was run.

## 2026-09-27: targeted international renderer introductions

GitHub reported **11 stars and 1 fork** during this check. Public counts do not
identify where a star came from, and no new star is attributed to these messages.
The [awesome-i18n listing PR #59](https://github.com/oh-jon-paul/awesome-i18n/pull/59)
merged on September 17. This is a discoverability result, not package adoption.

The following messages were submitted individually after checking contribution
channels, existing BidiLens threads and relevant renderer source. The returned
public URLs and bodies were read back through GitHub's API. The four new
introductions use each project's **Show and tell** category instead of opening
unreproduced bug reports or generic promotional issues.

| Project / language boundary | Public message | Specific reason and scope |
|---|---|---|
| Open WebUI / Svelte frontend, Python backend | [Discussion #31470](https://github.com/open-webui/open-webui/discussions/31470) | Acknowledges the existing `dir="auto"` Markdown blocks; offers Latin-name-first RTL fixtures and one optional paragraph/list-item pilot. No backend/model change or reproduced host bug is claimed. |
| NiceGUI / Python, Vue/Quasar frontend | [Discussion #6360](https://github.com/zauberzeug/nicegui/discussions/6360) | Offers native HTML or fixtures at `ChatMessage`/`Markdown`, preserving sanitization and source text. Explicitly states that BidiLens has no Python package and this is not a tested NiceGUI integration. |
| Translate You / Kotlin, Jetpack Compose | [Discussion #603](https://github.com/you-apps/TranslateYou/discussions/603) | Acknowledges `TextDirection.Content`; offers editable/read-only/history fixtures and source-copy checks. Known translation language may be preferable to inference. No device, OEM keyboard, IME or TalkBack validation is claimed. |
| Chats / React frontend, .NET gateway | [Discussion #145](https://github.com/sdcb/chats/discussions/145) | Proposes one opt-in React Markdown message pilot, not a gateway change. Checks the npm Node floor, preserves code/math/Markdown, and distinguishes source-only WPF from a NuGet or Avalonia package. |
| Chatbox / TypeScript, CSS | [Review comment on PR #3865](https://github.com/chatboxai/chatbox/pull/3865#issuecomment-5854751087) | Identifies invalid `direction: auto` CSS and overly broad alignment overrides in the actual diff. Offers native fixes and mixed-language acceptance fixtures without claiming a full Chatbox build/run. |
| Hermes Agent / TypeScript TUI | [Reply on issue #101606](https://github.com/NousResearch/hermes-agent/issues/101606#issuecomment-5854750493) | Answers a new contributor's L4 mirroring analysis with the retained implementation/test history, preserving the distinction between glyph mirroring, paragraph policy, Arabic shaping and logical source-copy. No duplicate PR or fresh test run is claimed. |

Exact submitted bodies are retained in [the dated message folder](outreach/2026-09-27/).
They disclose authorship/AI assistance and link the immutable `v0.4.0` source
where making web release claims. That release has 932 direction fixtures; newer
audit-branch fixes are not advertised as part of npm 0.4.0 or Android 0.1.2.
These messages are **submitted**, not maintainer acceptance, integrations or
endorsements. Future follow-up needs an actual question or materially new evidence.

### Mail and deliberately deferred routes

A focused authenticated Gmail search covered incoming BidiLens/project-related
messages after September 6, excluding our own messages, GitHub notifications and
npm notices. No new human technical reply was identified in that search. It was
not a complete inbox audit. The n8n post-approval/account-restoration notices
from September 6 were observed, but the public post URL was not verified here;
neither notice establishes maintainer acceptance or integration. No new email
was sent and no repeat cold-email wave was run.

- **FluffyChat / Dart:** an existing mixed-direction report is relevant, but its
  contribution rules prohibit LLM-generated code/documentation. No generated
  contribution or outreach was submitted. Human-led participation is required.
- **Avalonia / C#:** its contribution guide distinguishes reviewed AI assistance
  from autonomous agent contributions and tells autonomous agents to stop. No
  autonomous submission was made. BidiLens's WPF source is not an Avalonia adapter.
- **Enchanted / Swift:** source review found a MarkdownUI message boundary, but
  no matching reproduced defect or suitable existing public proposal was
  established. A listed personal email address was not scraped for promotion.
- **Previously declined or unchanged proposals:** Gemini CLI and Sentry were
  not bumped, nor were existing Codex, Lexical, assistant-ui, ADK Web and Agent
  Framework introductions duplicated.

The next useful result is an invited, host-specific fixture contribution or
bounded pilot, not a larger message count. Keep direction separate from physical
alignment, preserve author intent and logical source, and retain native-language,
security, accessibility and host-runtime review gates.

## 2026-10-02: mobile rendering evidence and focused OpenAI follow-up

- **OpenAI Codex app:** added one substantive
  [follow-up to issue #21563](https://github.com/openai/codex/issues/21563#issuecomment-5947996822)
  after checking the open issue and all existing comments. It adds independent
  paragraph/formula bases, physical-left alignment, additive LTR phrase and
  complete query-literal cases, plus the explicit author-intent limit of
  character-majority inference. The comment links commit-pinned fixtures and
  was read back after posting. It offers reusable native regression material,
  not a dependency demand, application-file patch or claim of Codex reproduction.
- **ChatGPT:** a separate
  [support report draft](MIXED_DIRECTION_ENGINEERING_BRIEF.md) is prepared.
  The official support page/chat is open, but the user is not logged in there
  and exact copied source, device/OS/app versions and capture time are pending.
  No ChatGPT support ticket, escalation, attachment upload or maintainer reply
  is claimed. The Codex issue is not a substitute for that report.
- **Evidence:** nine controlled before/after gallery pairs now include three
  390 px mobile reconstructions. Five new original captures remain private in
  the local gallery inbox; they were not published or uploaded to third parties.
  Fresh local browser checks passed 90/90; hosted CI passed 20/20 jobs on runtime
  revision `967201d`. Fixtures and tests do not establish proprietary deployment.

This is a verified public submission, not OpenAI review, acceptance, endorsement,
adoption or evidence of new stars. No duplicate promotional issue or bulk email
was sent. Follow up on an actual response or a materially new result, respecting
the cadence above.

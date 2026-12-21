# Mobile integration for events, venues, and personal data

This guide describes the Core API contract from merge commit `4a24d76` and the member venue photo endpoint added afterward. The target environment needs database migrations `011` through `013` and migration `021_venue_availability.sql` for shared venues, along with the matching Core API and worker. Venue photo delivery uses the existing schema and private image storage. Run the acceptance checks below against that environment before releasing the mobile integration.

## API conventions

- Existing MVP member routes use `X-Member-Id` as a member selector. The venue photo endpoint has its own authentication requirement below. JSON properties use `snake_case`. Core can omit null fields, so decode optional fields accordingly.
- Send an `Idempotency-Key` on writes. Reuse the same key when retrying the same action and payload. Generate a fresh key for a new action.
- When a route requires `If-Match`, send the resource's quoted ETag as returned by Core. On HTTP 412, reload the resource and let the member review the new state before retrying. HTTP 428 signals a missing precondition.
- Parse timestamps with their supplied offset and format them for the member's locale.

## Events and venues

| Endpoint | Integration |
| --- | --- |
| `GET /v1/events` | Current published and active events. Read optional `description` and `venue_id` alongside `venue`, `registration_status`, `registration_etag`, `host_member_id`, `capacity`, `remaining_seats`, `theme`, and `venue_package`. Use `venue_id` to open venue detail. Keep the venue label when there is only custom venue text. |
| `GET /v1/venues` | Active platform-wide venues and venues belonging to the member's community. Each row has `venue_id`, `name`, optional `city` and `region`, `country_code`, `members_here_now`, `upcoming_event_count`, and optional `next_event`. A venue can have zero upcoming events. |
| `GET /v1/venues/{venueId}` | Venue details and current or upcoming events. Show an unavailable state on HTTP 404, including retired or out-of-scope venues. |
| `GET /v1/venues/{venueId}/image` | Approved venue photo as binary `image/webp`. Use the venue ID from the venue or event response. See authentication and fallback behavior below. |
| `POST /v1/events/{eventId}/register` | Register without a JSON body. Refresh event and registration state after success. Handle `EVENT_CAPACITY_EXCEEDED` as a full event. |

Core persists `COMPLETED` after an active or published event's end time. Refresh discovery after an event change and reconcile cached events through `GET /v1/sync/changes` if the app uses offline sync. Hide registration and Go Live controls when Core reports a terminal status or the end time has passed. A cancelled or completed event can disappear from discovery, so keep an unavailable state for notifications and cached links.

Use **Venues** in member-facing copy.

### Venue photos

- Fetch the photo by URL-encoding the `venue_id` as a path segment. For custom venues with no ID, use the existing placeholder.
- Outside development, send a bearer token accepted by Core with a signed `member_id` claim. The current mobile OTP flow does not issue that token, so production mobile photo display depends on member authentication being available. In an environment running as `Development` with `Mvp__AllowInsecureMemberHeader=true`, the API accepts `X-Member-Id` for development testing when no Authorization header is sent.
- HTTP 200 returns the approved WebP derivative with an `ETag` and `Cache-Control: private, no-store`. Use the authenticated API request to render the image in memory and avoid persistent or shared caching.
- HTTP 404 means the photo is unavailable. Use a placeholder for venues without an approved photo and for retired or out-of-scope venues. Handle HTTP 401 as an authentication failure. An existing approved photo stays visible while a replacement waits for approval.

## Updates and attendee notifications

- `GET /v1/me/updates` returns an array snapshot containing `COMMIT_RECEIVED`, `CONNECTED`, `EVENT_NOW`, and `EVENT_UPCOMING`. It has no cursor. Preserve server ordering, key on `update_id`, and use the optional `request_id`, `conversation_id`, `member_id`, or `event_id` for navigation. The sender of a pending Commit remains anonymous.
- `GET /v1/notifications?limit=20&cursor={cursor}` returns `items` and an optional opaque `next_cursor`. Omit the cursor for the first page and pass the returned value unchanged for the next page. Use `notification_id` as the item key.
- `EVENT_DETAILS_CHANGED` and `EVENT_CANCELLED` are in-app notifications for registered or checked-in attendees. Read the event ID from `resource_id` and use optional `event_name` for the display label. Refresh event data for date or venue changes.
- For `EVENT_CANCELLED`, display `cancellation_reason` when present. Use generic cancellation copy when it is absent. Keep the notice readable if the event disappears from discovery. The Admin Portal requires a cancellation reason. The current member-hosted cancellation route takes no body, so its notifications can omit the reason.

## Member hosting

| Endpoint | Contract |
| --- | --- |
| `GET /v1/me/hosting-venue-options` | Active platform-wide and community-specific venue and package choices, with the venue's `timezone_id`. |
| `GET /v1/me/hosting-venue-options/{venueId}/overlap?startsAt=...&endsAt=...&eventId=...` | Advisory `has_overlap` boolean for overlapping published or active events, including other communities. The optional event ID excludes the host's current event. Hosts can still save and publish. |
| `GET /v1/me/hosted-events` and `GET /v1/me/hosted-events/{eventId}` | List owned events or load one event. The detail route returns an `ETag` header. |
| `POST /v1/me/hosted-events` and `PUT /v1/me/hosted-events/{eventId}` | Create a draft or update the event. Send `name`, `starts_at`, and `ends_at`. Optional fields are `description`, `venue_id`, `venue_package_id`, `custom_venue_text`, `capacity`, `min_attendees`, and `theme`. Send `If-Match` on update and keep the returned ETag. |
| `POST /v1/me/hosted-events/{eventId}/publish` and `POST /v1/me/hosted-events/{eventId}/cancel` | Send `If-Match` and an idempotency key. Both actions take no JSON body. |
| `POST /v1/me/hosted-events/{eventId}/invitations` | Send `{"member_ids":["..."]}` with the hosted event's ETag. |
| `GET /v1/me/hosted-events/{eventId}/dashboard` | Invitation counts, capacity, minimum attendance, and invitation details. |
| `GET /v1/me/event-invitations/{eventId}` | Load the invitee's invitation and its own ETag. |
| `POST /v1/me/event-invitations/{eventId}/accept` and `POST /v1/me/event-invitations/{eventId}/decline` | Send the invitation's ETag and an idempotency key. Both actions take no JSON body. Refresh invitation and registration state after a decision. |

Reopening an event is an admin action. It returns an eligible event to draft with future dates. Member-hosted screens should follow the state supplied by Core.

## Check-in and Go Live

- Scan `olga://check-in?event_id=…&token=…`. Decode the query values and send `{"token":"..."}` to `POST /v1/events/{eventId}/check-in` with the scanned event ID. A successful response contains the member's registration state.
- Start or extend a session with `POST /v1/events/{eventId}/live-mode` or `POST /v1/events/{eventId}/live-mode/extend` and `{"duration_minutes":60}` as an example. Stop with `DELETE /v1/events/{eventId}/live-mode`. Use `session_id`, `status`, and server-provided `active_until` to render the timer. Clear local Go Live state when a session expires, is ended by an admin, or becomes unavailable.
- `check_in_required` gates matching eligibility. Registration and Go Live have their own eligibility rules.

## Personal data

- List requests with `GET /v1/me/privacy-requests`. The existing create route is `POST /v1/me/privacy-requests` with `request_type` in the JSON body.
- Request a download only when the member selects **Download my data**. `GET /v1/me/export` returns a JSON attachment with `Cache-Control: no-store`. Keep the response out of telemetry and routine caches. Avoid background prefetch because generating the file records completion of an eligible export request.
- Refresh the request list after generation. Show download or save success only when the app confirms that action. Server status `COMPLETED` records generation, and a file-save failure can still occur on the device.

## Acceptance checks in dev

- A registered member receives an in-app notice after a date or venue change and sees current event details after refresh. An unrelated member receives no notice.
- A cancelled event drops from discovery, while the recipient can still read the cancellation notice and its reason. Also check generic copy for a member-hosted cancellation.
- An event that passes its end time is completed by the worker and no longer offers attendee actions. An admin-ended live session also clears from the member's UI.
- Venue list, detail, and hosting options include platform-wide venues and respect community-specific boundaries. Migration 021 makes existing venues platform-wide. Upcoming event and attendance data remain community-scoped. Cover a custom venue, an active venue with no upcoming events, and a retired venue.
- Fetch an approved venue photo as a member of the owning community. Verify that a member of another community can read a platform-wide venue photo, and that a community-specific venue in another community and a removed photo return 404, and that a caller without a signed member identity receives 401 outside the development override.
- Create, edit, publish, invite, and cancel a hosted event. Verify stale event and invitation ETags and retry an identical write with the same key.
- Open a personal data export, refresh the matching request, and cover a device file-save failure.

## Core source references

- `src/Olga.Core.Api/Program.cs`
- `src/Olga.Core.Contracts/Contracts.cs` and `src/Olga.Core.Contracts/SocialCapitalContracts.cs`
- `src/Olga.Core.Application/CoreApplication.cs`, `HostedEventService.cs`, and `AdminEventService.cs`
- `src/Olga.Core.Worker/EventCompletionWorker.cs` and `ProductNotifications.cs`

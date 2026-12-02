# Website compliance publication checks

The public pages describe the COMP3500 Group 56 prototype. The team confirmed `admin@4realcomputer.com` for general contact and personal data enquiries on 2 December 2026. Confirm the following with the team before merging and publishing the notices.

- Which person or organisation operates the deployed site and should be named in the privacy notice?
- Who monitors the contact mailbox and handles personal data access and correction requests? What process should users follow?
- Which providers and sign-in options the deployment actually enables. Confirm production cookies, edge and service logging, data locations, and retention for account records, builds, logs and backups. Assess consent by storage purpose and the rules applicable to the intended audience. The checked application source has no app-authored cookies or tracking integration.
- Which product photos can be redistributed on public previews and deployments. The inventory in `public/images/products/SOURCES.md` records where the photos came from. Public distribution still needs permission or another documented basis. Ask the catalogue owner to verify rights or approve replacement assets. Separately confirm the terms for the Google sign-in mark.
- Whether additional notices apply to the deployed dependency set or server image. The site includes notices for the browser bundles and self-hosted fonts identified in a local build. The Go API directly depends on [keyfunc](https://github.com/MicahParks/keyfunc/blob/main/LICENSE), [golang-jwt](https://github.com/golang-jwt/jwt/blob/main/LICENSE), and the [MongoDB Go driver](https://github.com/mongodb/mongo-go-driver/blob/master/LICENSE). Check the exact server image and transitive components before redistributing it.

## Related changes

[PR #12](https://github.com/Comp3500-SoftwareEngineering/website/pull/12) merged at `4c7c1b8`, which Leon merged into [PR #13](https://github.com/Comp3500-SoftwareEngineering/website/pull/13) at `851b325`. The reviewed `origin/main` was `f8aaded`, with later local setup changes from PR #18. The sign-in and saved-build implementations reviewed for the notices are the same on both branches.

[PR #15](https://github.com/Comp3500-SoftwareEngineering/website/pull/15) is open at `2b8cde6`. The second PR to merge must update the saved-build and browser-storage disclosures before publication. PR #15 separates guest browser builds from signed-in server builds, removes automatic upload and local mirroring, and offers an explicit restore for earlier browser builds when no guest builds exist. Its confirmed clear action removes the account’s synced builds. The account, the server’s account ID and version record, and any browser copies remain. Recheck the final implementation when updating both notices.

The homepage heading changed to “PC components” in `0f7c072` alongside the new indicative-price copy. The heading remains an `h1`, and the section still shows the same `latest` product selection. Confirm which label the team wants for that selection.

Separate storefront follow-ups include the following.

- Header and search overlay keyboard order, dialog behavior, input boundaries, and visible focus on the overlay.
- Builder delete-confirmation focus restoration, focus around sticky controls, and an inline label for indicative totals. Follow the BuildSession verification skill when touching confirmation or refresh behavior.
- Product-detail price and warranty context, and fuller checks of exact models and image descriptions. The RX 7600 XT lists 700 W as the recommended PSU. AMD’s reference guide and Sapphire’s PULSE specifications list a 600 W minimum. Ask the catalogue owner to clarify the intended source and variant before changing catalogue data or compatibility inputs.

## Verification

With a static preview running, set `TEST_URL` to its address and run `bun tests/website-compliance.browser.mjs`. The test checks the information routes, contact links, keyboard focus, responsive layout and catalogue image text. It writes screenshots to a temporary directory.

Leon’s [review of `851b325`](https://github.com/Comp3500-SoftwareEngineering/website/pull/13#issuecomment-7348845550) records the checks for that commit. Rerun the checks for any later revision and verify the deployed preview separately before publishing.

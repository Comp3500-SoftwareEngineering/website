# Website compliance publication checks

The public pages describe the source behaviour of the COMP3500 Group 56 prototype. Before publishing them as final notices, confirm the following with the team:

- Who operates the deployed site and what contact or process handles personal data access and correction.
- Which providers and sign-in options the deployment actually enables. Confirm production cookies, edge and service logging, data locations, and retention for account records, builds, logs and backups. Assess consent by storage purpose and the rules applicable to the intended audience. The checked application source has no app-authored cookies or tracking integration.
- Which product photos can be redistributed on public previews and deployments. The inventory in `public/images/products/SOURCES.md` records where the photos came from. Public distribution still needs permission or another documented basis. Ask the catalogue owner to verify rights or approve replacement assets. Separately confirm the terms for the Google sign-in mark.
- Whether additional notices apply to the deployed dependency set or server image. The site includes notices for the browser bundles and self-hosted fonts identified in a local build. The Go API directly depends on [keyfunc](https://github.com/MicahParks/keyfunc/blob/main/LICENSE), [golang-jwt](https://github.com/golang-jwt/jwt/blob/main/LICENSE), and the [MongoDB Go driver](https://github.com/mongodb/mongo-go-driver/blob/master/LICENSE). Check the exact server image and transitive components before redistributing it.

## Work deferred while PR #12 is open

[PR #12](https://github.com/Comp3500-SoftwareEngineering/website/pull/12) is open at `71902ab`. The reviewed GitHub `main` and local `origin/main` point to `788e15f`. Its changes cover the header, search overlay, category navigation, search logic, builder, product details, and shared CSS. PR A has no changed files in common with that diff.

- Header and search overlay keyboard order, dialog behavior, input boundaries, and visible focus on the overlay.
- Builder delete-confirmation focus restoration, focus around sticky controls, and an inline label for indicative totals. Follow the BuildSession verification skill when touching confirmation or refresh behavior.
- Product-detail price and warranty context, and fuller checks of exact models and image descriptions. The RX 7600 XT lists 700 W as the recommended PSU. AMD’s reference guide and Sapphire’s PULSE specifications list a 600 W minimum. Ask the catalogue owner to clarify the intended source and variant before changing catalogue data or compatibility inputs.

Account settings, authentication changes, and server-side deletion workflows belong to PR B.

## Verification and limitations

With the static preview running, set `TEST_URL` to its address and run `bun tests/website-compliance.browser.mjs`. The test checks the information routes, footer links, keyboard focus and responsive layout. It writes screenshots to a temporary directory.

- `bun run check` reports zero diagnostics, `bun test` passes 85 tests on the Windows checkout, and `bun run build` generates 42 pages with the existing Shiki/CSP warning. Git's `core.autocrlf=true` checks out the catalogue export with CRLF, while the generator emits LF. The export test now accepts checkout line endings and still compares all other text exactly. No catalogue data was edited.
- The dedicated headed Chrome regression passes. The earlier Chrome review also checked 200% native zoom on all five pages, verified sign-in focus in a local fixture, and ran axe on the new pages. Axe reported zero violations and flagged the gradient for manual contrast review. Screen-reader testing and production sign-in remain unverified.
- The full navigation suite timed out after the catalogue checks. A targeted rerun passed direct category and search navigation, client navigation into the builder, part selection, summary, and reload.
- The full builder suite fails at 1440 × 900 because the sticky `#build-bar` covers the Ryzen 5 7600 picker result at its click point. The same failure reproduced on an unmodified `main` build at `788e15f`. Keep the fix coordinated with PR #12.

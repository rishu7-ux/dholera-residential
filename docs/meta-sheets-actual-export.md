# Actual consent export — TEST candidate only

Owner confirms actual affirmative Sheet delivery for form 1155855653982143 and lead 28953119664384234: answer `yes_i_agree_`, Sheet1. Read-only Graph retrieval of that exact synthetic lead independently returned the same form, value and consent key; no personal contact fields were saved. The exact key and creation time are in config/meta/actual-test-consent-export.json.

The mapping now permits this encoded affirmative value only for this newly approved form. The existing display-value policy and direct Meta checkbox validation are preserved. For a configured policy, the submitted answer must match exactly after surrounding whitespace trimming. No, blank, missing, test-tool dummy values and unrelated affirmative strings are rejected. No old lead is retrospectively marked consented.

The Graph consent key is verified; exact equality to the private Sheet header still requires a Google-side check. A staged TEST policy uses that provider key and fails closed if the incoming column differs; it does not guess an alternate header. Actual spreadsheet identity/new URL and installed-file comparison results remain pending. Existing Code.gs already forwards the extra field, so polling code/manifest need no changes.

The separate hosted candidate is restricted to the new form and the single approved synthetic ID, with cutoff at that lead's actual creation timestamp. Existing HMAC and protection credentials are reused. No scheduled poll, Production changes, direct Meta callback changes, Meta campaign changes or synthetic customer imports are performed during staging. Negative/missing/dummy hosted requests may be checked without creating CRM records.

# Navigation page tests

Page tests use the same test-spec folder and `oa test` command as API tests. Set `"type": "page"` in the test spec and set `request.page` to a navigation JSON path relative to the workspace root. A root-level `page` path is still accepted for existing page specs. API test specs declare `"type": "api"` and keep their request/response definitions. Existing API specs with a `request` and no `type` remain compatible.

The runner checks page metadata against the nav schema registered as `nav` in `.oa/schemas/index.json` (or the CLI's bundled nav schema when the workspace has no nav schema) and opens the page at `pages.web` joined with the navigation file's top-level `url`.

Local page-test invocations do not bootstrap remote application metadata or authentication. This lets `oa test --local ./specs/pages/...` run when the configured system API cannot resolve the current application. API tests continue to initialize application and authentication context as before.

The page runner uses Playwright Chromium in headless mode. It checks the metadata schema, HTTP response, resolved route, rendered content, and browser errors. When `request.steps` is present, each step runs its inputs, actions, wait, and validations in order. The top-level `validations` run after all steps. Results are printed in the same validation table used by API tests, and a failed assertion makes the command fail. Without configured steps, signup pages retain the legacy built-in signup wizard test; its API calls are intercepted with local fixtures.

Inputs are a map from accessible field name (or matching label, placeholder, `name`, or `id`) to the value to fill. Supported actions currently include `click`, whose selector may identify a button by exact text. Waits can target text or a supported selector and one of the Playwright visibility states. Validation types include page route, text visibility, input value, and selector visibility.

```json
{
  "type": "page",
  "request": {
    "page": "data/system/navs/identity/auth.login.json",
    "steps": [
      {
        "name": "reject malformed email",
        "inputs": { "email": "not-an-email" },
        "actions": [
          { "type": "click", "selector": { "text": "Continue" } }
        ],
        "wait": {
          "for": "text",
          "value": "Email is invalid",
          "state": "visible"
        },
        "validations": [
          { "type": "text", "value": "Email is invalid", "state": "visible" }
        ]
      }
    ]
  },
  "validations": [
    { "type": "page", "path": "/auth/login" }
  ]
}
```

Install the Playwright browser once in a CLI environment with:

```bash
npx playwright install chromium
```

Examples:

```bash
oa test ./specs/pages/identity/auth.signup.json
oa test ./specs/directory/sessions/create.json
oa test ./specs/pages
```

Example legacy page test spec:

```json
{
  "code": "identity.auth.signup.page",
  "name": "Identity: Signup Page",
  "type": "page",
  "page": "data/system/navs/identity/auth.signup.json"
}
```

Page tests require `pages.web`. A referenced page containing a signup control must define a verified identity step, credential method, available role, team details/review steps, and the corresponding configured controls used by the signup component.

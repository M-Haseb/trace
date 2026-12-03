# Trace website

This is the part you see in the browser. It is plain HTML, CSS and JavaScript. There is nothing to build or install.

## Files

| File | What is inside |
|---|---|
| `index.html` | The pages |
| `styles.css` | Colors and layout |
| `app.js` | How the site works |
| `mock.js` | Fake answers for trying the site without a server |
| `config.js` | Server address and test results |
| `DESIGN.md` | Design notes |

## Try it without a server

Open the site and add `?mock` to the end of the address.

You can also preview a screen with `?mock&state=emergency`. Other names are `answered`, `history`, `long`, `searching`, `waking`, `not_covered`, `rate_limited`, `server_error`, `network_error`, `empty_input` and `long_input`.

## Connect it to the server

Open `config.js`. Put the server address in `API_BASE_URL` and keep `USE_MOCK` set to `false`. The server must also allow the address of the website.

## Test results

The numbers on the Evaluation page come from `config.js`.

# Trace server

This is the part that searches the pages and writes the answers.

## Set it up (Windows PowerShell)

You need Python 3.12 and a free key from [Groq](https://console.groq.com). Run these inside the `backend` folder.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python scripts\build_index.py --download
Copy-Item .env.example .env
```

Open `.env` and paste your key after `GROQ_API_KEY=`. Never put the key in `.env.example` because that file is shared.

Then start the server.

```powershell
.venv\Scripts\python -m uvicorn app.main:app --port 8000
```

In a second window start the website from the main folder.

```powershell
python -m http.server 5517 --directory frontend
```

Open http://localhost:5517 in your browser.

## Run the tests

```powershell
.venv\Scripts\python -m unittest discover -s tests -v
```

## Run the evaluation

```powershell
$env:PYTHONUTF8=1
.venv\Scripts\python eval\eval_retrieval.py
.venv\Scripts\python eval\run_answers.py
.venv\Scripts\python eval\judge.py
```

- The first script tests the search.
- The second asks every question.
- The third checks the answers.

The last two skip work that is already saved. To test a change, first move `answers.json` and `judgements.json` somewhere else. The files ending in `_v1` hold the results from before the change.

The free Groq plan has a daily limit that is smaller than one full run. The script stops when it hits the limit. Run it again the next day and it carries on.

Use `eval\gen_questions.py` only if you want a new set of questions.

## Put it online

The server is set up for Vercel. Import the project and choose `backend` as the Root Directory. The file `vercel.json` handles the build.

Add these settings under Environment Variables.

| Name | Value |
|---|---|
| `GROQ_API_KEY` | Your key |
| `ALLOWED_ORIGINS` | The address of your website |

For the website make a second project and choose `frontend` as the Root Directory. Put the server address in `frontend/config.js`.

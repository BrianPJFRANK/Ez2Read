# Ez2Read

<p align="center">
  <img src="public/icon.png" alt="Ez2Read icon" width="96" height="96" />
</p>

Ez2Read is a local-first reading workbench. Paste a URL or open a document, read the cleaned article, then ask a model you configure to mark important passages, write a summary, and keep your notes next to the original text.

Articles, analysis, notes, and the API key stay on this computer. There is no account and no cloud sync.

The interface is in Traditional Chinese.

## Screenshots

**Import a URL or a file**

![Import screen](docs/screenshots/home.png)

**Read the source, with highlights and a side panel for summary, key points, and notes**

![Reading workbench](docs/screenshots/reader.png)

**Choose the model, appearance, and summary language**

![Settings](docs/screenshots/settings.png)

## What it does

- Import a public web page, PDF, DOCX, Markdown, or plain text file.
- Extract the title and body, then show the full text in a reading layout.
- Analyze the article with any OpenAI-compatible API, including a local endpoint.
- Highlight claims, evidence, definitions, and conclusions on the original text. Quotes that cannot be matched back to the source are dropped.
- Jump from a key point, outline item, glossary entry, or note back to the sentence it came from.
- Select text to highlight it, change size or weight, copy it, or write a note.
- Export the summary, highlights, reasons, and notes as Markdown.
- Keep a local library, pin items, rename titles, and restore the last reading position.

## Download

Windows builds are published on [GitHub Releases](https://github.com/BrianPJFRANK/Ez2Read/releases).

1. Download `Ez2Read-Setup-0.1.0.exe`.
2. Run the installer.
3. Open Ez2Read from the desktop or Start menu.

The current installer is unsigned, so Windows may warn about an unknown publisher.

Desktop data is stored in `%APPDATA%\Ez2Read\data`.

## Run from source

Requires Node.js 22 or later.

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Development data is stored in `data/` inside the project. That folder is gitignored.

To build the Windows installer:

```bash
npm run desktop:pack
```

The installer is written to `release/`.

## Model setup

Open **設定** and enter:

- Base URL
- API key
- Model name
- Context length
- Summary language

The key is stored only in the local database. The settings screen does not show a saved key again.

## Privacy

Ez2Read fetches pages and files on the local machine, calls the model endpoint you configure, and writes results to SQLite on disk. Nothing is uploaded to an Ez2Read server.

## Stack

Next.js, React, TypeScript, Tailwind CSS, SQLite, and Electron for the Windows app.

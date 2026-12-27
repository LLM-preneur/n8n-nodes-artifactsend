# n8n-nodes-artifactsend

This is an [n8n](https://n8n.io) community node for [ArtifactSend](https://artifactsend.com). Share a document as a link from any workflow, see who read it and how far, and know when to follow up.

- **ArtifactSend** shares files, web pages, HTML and Markdown, makes a link for each person, reads reports and fills data rooms. It also works as a tool for AI agents.
- **ArtifactSend Trigger** starts a workflow when someone opens a link, finishes reading, asks a question and more.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Trigger events](#trigger-events) · [Example workflows](#example-workflows) · [Good to know](#good-to-know) · [Compatibility](#compatibility) · [Support](#support)

## Installation

In n8n, open **Settings > Community nodes**, select **Install** and enter `n8n-nodes-artifactsend`. The n8n guide to [community nodes](https://docs.n8n.io/integrations/community-nodes/installation/) has more ways to install.

## Credentials

You need an ArtifactSend account and an API key.

1. Sign in to ArtifactSend and open [artifactsend.com/app/api](https://artifactsend.com/app/api).
2. Make a key and copy it. It starts with `as_` and is shown once.
3. In n8n, create an **ArtifactSend API** credential and paste the key. n8n checks it right away.

The key acts as you, in the space you have open in ArtifactSend. To use the trigger, you must be the owner or an admin of that space. You can remove a key on the same page at any time, and it stops working at once.

## Operations

| Resource | Operation | What it does |
|---|---|---|
| Link | Share | Creates a link for a file from an earlier step, a web address, HTML or Markdown. You choose the title, who can open it, a list of people, downloads, when it closes and the folder. |
| Link | Create for a Person | Creates another link to the same file for one person, so their reading shows on its own. You can let only their email open it. |
| Link | Get | Returns a link and its settings. |
| Link | Get Many | Returns your links, newest first. You can filter by words in the title. |
| Link | Get Report | Returns who read a link, for how long, how far, and what they downloaded. |
| Link | Replace Document | Puts a new version behind a link you already sent. The link stays the same, also the links you made for one person. |
| Link | Update | Changes who can open a link, when it closes, downloads, the title or the folder, or turns it on again. |
| Link | Turn Off | Closes a link so nobody can open it. Its report stays. |
| Data Room | Create | Creates one link for several documents, with folders and an agreement visitors accept first. |
| Data Room | Get Many | Returns your data rooms, newest first. |
| Data Room | Add Document | Puts a document you shared before in a data room, in a folder if you like. |
| Data Room | Get Report | Returns who read which document, who accepted the agreement, and the questions they asked. |
| Person | Get Many | Returns everyone who read your links, with each document they read, and who to follow up with now and why. |

Pick a link or a data room from the list, or give its URL or ID.

## Trigger events

Choose one or more events in the **ArtifactSend Trigger** node.

| Event | When it starts the workflow |
|---|---|
| Agreement Accepted | A visitor accepts the agreement of a data room. |
| Comment Added | A reader comments on a document. |
| Data Room Opened | A visitor opens a data room. |
| File Downloaded | A reader downloads a file from a link or a data room. |
| Form Submitted | Someone fills in one of your forms. |
| Link Opened | Someone opens a link for the first time. |
| Question Asked | A reader asks a question on a link or in a data room. |
| Reader Finished Reading | A reader leaves a link. You get how far they read, how long, and a line on when to follow up. |
| Sale Made | A buyer pays to open one of your files. |
| Voice Feedback Received | A tester sends voice feedback on a prototype, with their words as text. |

**Reader Finished Reading** comes at the end of every visit, also a short one. Add the option **Only When They Read to the End** to skip visits that stopped earlier.

An event has the link or data room, the reader (`null` when the link does not ask for an email) and the details of that event. It never has the content of your document.

## Example workflows

You can import these from the [examples folder](https://github.com/LLM-preneur/n8n-nodes-artifactsend/tree/main/examples). In n8n, open a new workflow, select **Import from file** in the menu, then pick your own credentials.

### 1. Send a proposal when someone asks for one

1. Add an **n8n Form Trigger** with the fields Name and Email. A trigger from your CRM works the same way.
2. Add **ArtifactSend**, resource **Link**, operation **Create for a Person**. Pick your proposal under **Link**, then map **Name** and **Email** from the form. On the Pro plan, turn on **Only This Email Can Open It** if nobody else should read it.
3. Add **Gmail** or another email node. Write to the address from the form and put `{{ $json.url }}` in the message.

Each person gets their own link, so each has their own report.

### 2. Tell the team in Slack when someone finishes reading

1. Add **ArtifactSend Trigger** with the event **Reader Finished Reading** and the option **Only When They Read to the End**.
2. Add **Slack**, operation **Send a message**, and pick a channel.
3. Use a message such as `{{ $json.reader?.name ?? $json.reader?.email ?? $json.recipient?.name ?? 'Someone' }} read {{ $json.link.title }} to the end. {{ $json.followUp.hint }}`

Turn the workflow on, and the message comes a moment after the reader leaves the page.

### 3. Keep one client link up to date

Import `weekly-client-report-same-link.json`. Every Monday it builds a page from your numbers and puts it behind the link your client already has, with **Replace Document**.

### 4. Give each person in a Google Sheet a link of their own

Import `link-per-person-from-google-sheets.json`. It reads the sheet, makes a link to your deck for each row and writes it back, so you see which investor or lead read it.

### 5. Turn HTML from an AI agent into a link

Import `html-page-to-link.json`. It shares the HTML of the step before as a page people open in a browser.

### 6. Get a list of people to follow up with every morning

1. Add a **Schedule Trigger** for 9 in the morning on weekdays.
2. Add **ArtifactSend**, resource **Person**, operation **Get Many**, with the filter **Only People to Follow Up With Now**.
3. Add an email or Slack node. Each item has the name, the email, the reason in `followUpWhy` and the documents they read in `files`.

More ways to use the two together, with the steps, are in the [n8n guides](https://artifactsend.com/guides/n8n-integration).

## Good to know

- **Your n8n needs a public https address for the trigger.** ArtifactSend sends events only to addresses it can reach, so a trigger on `localhost` shows an error when you turn it on. The other operations work anywhere.
- **Events are checked.** Each delivery is signed, and the trigger refuses one with a wrong signature or an old one. Keep the clock of your n8n server right.
- **A space holds up to 25 event subscriptions.** The trigger uses one for each event you choose. Turning the workflow off removes them.
- **Large files.** A PDF, Word, PowerPoint or Excel file, or an HTML or Markdown page, can be up to 100 MB. The node sends a file over 20 MB in parts.
- **Many items.** ArtifactSend takes 30 changes and 20 uploads a minute. The node waits and goes on when it reaches that limit.
- **Safe to try again.** With **Retry On Fail**, a second try does not make a second link.
- **Person, Get Many** returns up to 500 people and leaves out people from your own company. New reading can take up to 30 minutes to show there. Use **Get Report** or the trigger for the latest.
- What readers type, such as names, questions and comments, is their own text. Treat it as data when you pass it to an AI step.

## Compatibility

Tested with n8n 2.50.20 on Node.js 24. The package has no dependencies of its own.

## Support

- API reference, [artifactsend.com/developers](https://artifactsend.com/developers)
- Privacy, [artifactsend.com/privacy](https://artifactsend.com/privacy)
- Questions and problems, [hello@artifactsend.com](mailto:hello@artifactsend.com)

## License

[MIT](LICENSE)

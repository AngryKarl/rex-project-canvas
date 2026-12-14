# Security and data handling

REX Project Canvas is a single-user tool. Treat its storage as plain text.

- Board data lives in localStorage under the current origin. Other code on that origin may have access. A board is an organizational boundary. For sensitive work use separate trusted environments and follow your own data policies.
- The plugin reads DSH workspace entries to display the destination picker. It uses the chosen workspace to create a native session and prepare a draft on request. It stores the latest binding and the input versions used to prepare the draft. It never sends messages automatically. A native draft becomes subject to the host's storage and sync behavior even before you send it.
- **Select from chat** reads the bound session on demand. The picker examines the loaded chat projection and offers up to 20 completed visible assistant answers. It filters reasoning blocks, tool calls and incomplete turns. Review the proposed text yourself. Closing the picker discards pending selections. Appending saves only chosen passages, source session and message identifiers, passage numbers and the board input context. Earlier approved versions can keep their source links after rebinding or editing.
- Journal entries stay in this board. Assigned notes enter the receiving cards' task previews and any native drafts you prepare there. A person or model may repeat this content in a result. Downstream approved results and Markdown exports can therefore contain information originally recorded in the journal.
- Updating or retiring a journal entry preserves its history and previously approved snapshots. The first launch of 0.6 on the same origin copies readable 0.5 data into a separate storage key. The legacy copy remains available to the older version. Remove old boards from that version too if needed.
- Check the destination, contents, model and tool permissions before sending. An imported template or upstream result can contain misleading instructions. Validation checks fields and dependencies only. Use fictional data for testing.
- The original goal, titles and task definitions remain in templates even after a brief edit. Markdown exports contain the approved text. Check both before sharing. Keep your own copies of deliverables.
- Delete local boards from the More menu before uninstalling. Deletion does not remove host-side chats, browser backups or exported files. Clearing all site storage may affect other applications on that origin.
- The release includes SHA256SUMS for download integrity. Inspect the source and build locally when appropriate. Run builds in a dedicated checkout. The build replaces the generated dist and out directories.

## Report a problem

Use the repository's **Security → Report a vulnerability** option when available. Otherwise open an issue asking the maintainer for a private contact, without sensitive details. Include a version and an isolated reproduction using synthetic data only. Never upload profiles, credentials, full logs, real project data or personal screenshots.

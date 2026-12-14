# Security and data handling

REX Project Canvas is a single-user tool. Treat its storage as plain text.

- Board data lives in localStorage under the current origin. Other code on that origin may have access. A board is an organizational boundary. For sensitive work use separate trusted environments and follow your own data policies.
- The plugin reads DSH workspace entries to display the destination picker. It uses the chosen workspace to create a native session and prepare a draft on request. It keeps the most recent session ID per card. It does not read back conversations or submit messages. A native draft becomes subject to the host's storage and sync behavior even before you send it.
- Check the destination, contents, model and tool permissions before sending. An imported template or upstream result can contain misleading instructions. Validation checks fields and dependencies only. Use fictional data for testing.
- The original goal, titles and task definitions remain in templates even after a brief edit. Markdown exports contain the approved text. Check both before sharing. Keep your own copies of deliverables.
- Delete local boards from the More menu before uninstalling. Deletion does not remove host-side chats, browser backups or exported files. Clearing all site storage may affect other applications on that origin.
- The release includes SHA256SUMS for download integrity. Inspect the source and build locally when appropriate. Run builds in a dedicated checkout. The build replaces the generated dist and out directories.

## Report a problem

Use the repository's **Security → Report a vulnerability** option when available. Otherwise open an issue asking the maintainer for a private contact, without sensitive details. Include a version and an isolated reproduction using synthetic data only. Never upload profiles, credentials, full logs, real project data or personal screenshots.

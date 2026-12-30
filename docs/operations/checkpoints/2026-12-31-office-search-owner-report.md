# Arabic search and owner report

The service directory now understands additional conversational Arabic requests. Previous matches keep their original order. A new search leaves the selected draft intact. Unsupported requests must not select a neighboring service.

The owner report separates the repository connection from the actions available inside the chat. It links to the reviewed branch and reports the directory status without embedding its address. It never attaches a draft to those links.

## Verification before publication

- 151 directory tests passed, with no changes to the prior results of 1,149 searches.
- 43 owner interface tests and 40 chat and routing tests passed. A further 20 cases passed with isolated router dependencies.
- Both views were exercised in an emulated browser at widths of 320, 390, 400, 768 and 1360 pixels.
- Live site verification is separate from these checks.

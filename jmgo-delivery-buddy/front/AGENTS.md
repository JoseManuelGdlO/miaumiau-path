<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep prototype data in a shared in-memory provider; the validated starting load is the source of inventory and checkout reconciliation so edits propagate consistently.
- Model delivery payment as prepaid value plus outstanding cash/virtual allocation; require transfer evidence before completion to prevent prepaid orders bypassing receipts.
- When the route has no open stops, send the driver to checkout before the waiting screen. The waiting screen appears only after the deposit is registered. Route completion does not release the driver to Call Center.

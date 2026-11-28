import { useCallback, useEffect, useState, type FormEvent } from "react";
import { authenticatedFetch, type WorkspaceSummary } from "./auth";
import { ChangeHistoryDialog } from "./ChangeHistoryDialog";
import { ContextMenu } from "./ContextMenu";
import { messages } from "./locales/pt-BR";

type Role = "admin" | "editor" | "viewer";
interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

const roleLabels: Record<Role, string> = {
  admin: messages.roleAdmin, editor: messages.roleEditor, viewer: messages.roleViewer
};

export function Administration({ workspace, onAccessLost }: {
  workspace: WorkspaceSummary;
  onAccessLost: () => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newRole, setNewRole] = useState<Role>("editor");
  const [adding, setAdding] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const endpoint = `/api/workspaces/${workspace.id}/memberships`;
  const canProvisionUsers = import.meta.env.DEV;

  const load = useCallback(async () => {
    setState("loading");
    try {
      const response = await authenticatedFetch(endpoint);
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (!response.ok) throw new Error("Membership lookup failed.");
      const data = await response.json() as { memberships: Member[] };
      setMembers(data.memberships);
      setState("ready");
    } catch {
      setState("error");
    }
  }, [endpoint, onAccessLost]);

  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  async function changeMember(member: Member, change: { role: Role } | { active: boolean }) {
    const confirmation = "role" in change
      ? messages.confirmRoleChange(member.name, roleLabels[change.role])
      : messages.confirmStatusChange(member.name, change.active);
    if (!window.confirm(confirmation)) return;
    setBusyId(member.id);
    setFeedback("");
    try {
      const response = await authenticatedFetch(`${endpoint}/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change)
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (response.status === 409) {
        setFeedback(messages.lastAdminError);
        return;
      }
      if (!response.ok) throw new Error("Membership update failed.");
      setFeedback(messages.membershipSaved);
      await load();
    } catch {
      setFeedback(messages.membershipError);
    } finally {
      setBusyId(null);
    }
  }

  function closeAddUser() {
    setAddOpen(false);
    setNewEmail("");
    setNewRole("editor");
  }

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (adding || busyId !== null) return;
    setFeedback("");
    setAdding(true);
    try {
      const response = await authenticatedFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newEmail.trim(), role: newRole })
      });
      if (response.status === 401 || response.status === 403) { onAccessLost(); return; }
      if (response.status === 400) { setFeedback(messages.userInvalid); return; }
      if (response.status === 409) { setFeedback(messages.userDuplicate); return; }
      if (!response.ok) { setFeedback(messages.userAddError); return; }
      await load();
      closeAddUser();
      setFeedback(messages.userAdded);
    } catch {
      setFeedback(messages.userAddError);
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="administration" aria-labelledby="administration-title">
      <header className="administration__heading">
        <div><h3 id="administration-title">{messages.users}</h3><p>{workspace.name}</p></div>
        {canProvisionUsers && <button className="jl-button jl-button--primary" type="button"
          onClick={() => { setFeedback(""); setAddOpen(true); }} disabled={adding || busyId !== null}>
          {messages.addUser}</button>}
      </header>
      {!canProvisionUsers && <p className="settings-notice" role="note">{messages.productionProvisioningUnavailable}</p>}
      {state === "loading" && <p role="status">{messages.membersLoading}</p>}
      {state === "error" && (
        <div role="alert">
          <p>{messages.membersError}</p>
          <button type="button" onClick={() => void load()}>{messages.retry}</button>
        </div>
      )}
      {state === "ready" && members.length === 0 && <p>{messages.membersEmpty}</p>}
      {state === "ready" && members.length > 0 && (
        <div className="membership-table-wrap">
          <table className="membership-table" aria-label={messages.users}>
            <thead><tr><th scope="col">{messages.memberIdentity}</th><th scope="col">{messages.role}</th>
              <th scope="col">{messages.memberStatus}</th><th scope="col">{messages.memberActionsColumn}</th></tr></thead>
            <tbody>{members.map((member) => (
              <tr key={member.id}>
                <th scope="row" className="member-identity"><strong>{member.name}</strong><span>{member.email}</span></th>
                <td><select aria-label={`${messages.role}: ${member.name}`} value={member.role} disabled={busyId !== null}
                  onChange={(event) => void changeMember(member, { role: event.target.value as Role })}>
                  <option value="admin">{messages.roleAdmin}</option>
                  <option value="editor">{messages.roleEditor}</option>
                  <option value="viewer">{messages.roleViewer}</option>
                </select></td>
                <td><span className={`membership-status${member.active ? " is-active" : " is-inactive"}`}>
                  {member.active ? messages.active : messages.inactive}</span></td>
                <td><ContextMenu label={messages.memberActions(member.name)} menuId={`member-actions-${member.id}`}
                  disabled={busyId !== null}>
                  <button type="button" role="menuitem" disabled={busyId !== null}
                    onClick={() => void changeMember(member, { active: !member.active })}>
                    {member.active ? messages.deactivate : messages.activate}</button>
                </ContextMenu></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {feedback && !addOpen && <p role="alert" className="feedback">{feedback}</p>}
      {addOpen && canProvisionUsers && <ChangeHistoryDialog title={messages.addUser} closeLabel={messages.closeForm}
        onClose={closeAddUser} className="settings-form-dialog" hasUnsavedChanges={Boolean(newEmail || newRole !== "editor")}
        busy={adding} dismissOnBackdrop={false}
        footer={(requestClose) => <div className="settings-form-dialog__actions">
          <button className="jl-button jl-button--primary" type="submit" form="add-member-form"
            disabled={adding || busyId !== null}>{adding ? messages.addingUser : messages.addUser}</button>
          <button className="jl-button--tertiary" type="button" onClick={requestClose} disabled={adding}>
            {messages.calendarCancel}</button>
        </div>}>
        <form id="add-member-form" className="member-add-form" onSubmit={(event) => void addMember(event)}>
          <label htmlFor="new-member-email">{messages.addUserEmail}</label>
          <input id="new-member-email" type="email" required maxLength={254} autoComplete="email"
            value={newEmail} onChange={(event) => setNewEmail(event.target.value)} disabled={adding} />
          <label htmlFor="new-member-role">{messages.addUserRole}</label>
          <select id="new-member-role" value={newRole} disabled={adding}
            onChange={(event) => setNewRole(event.target.value as Role)}>
            <option value="admin">{messages.roleAdmin}</option>
            <option value="editor">{messages.roleEditor}</option>
            <option value="viewer">{messages.roleViewer}</option>
          </select>
          {feedback && <p role="alert" className="feedback">{feedback}</p>}
        </form>
      </ChangeHistoryDialog>}
    </section>
  );
}

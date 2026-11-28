import { useState } from "react";
import { Administration } from "./Administration";
import { WorkingCalendar } from "./WorkingCalendar";
import { Tabs } from "./Tabs";
import type { WorkspaceSummary } from "./auth";
import { messages } from "./locales/pt-BR";

type SettingsTab = "calendar" | "administration" | "preferences";

export function Settings({ workspace, adminWorkspace, onAccessLost, onBack, initialTab = "calendar" }: {
  workspace: WorkspaceSummary;
  adminWorkspace: WorkspaceSummary | null;
  onAccessLost: () => void;
  onBack: () => void;
  initialTab?: SettingsTab;
}) {
  const [selectedTab, setSelectedTab] = useState<SettingsTab>(initialTab);
  const tabs = [
    { id: "calendar", label: messages.calendarSettingsTab, content:
      <WorkingCalendar workspace={workspace} onAccessLost={onAccessLost} /> },
    ...(adminWorkspace ? [{ id: "administration", label: messages.administrationSettingsTab, content:
      <Administration workspace={adminWorkspace} onAccessLost={onAccessLost} /> }] : []),
    { id: "preferences", label: messages.preferencesSettingsTab, content: <div className="settings-view__planned">
      <section aria-labelledby="profile-settings-title">
        <h3 id="profile-settings-title">{messages.profileSettings}</h3>
        <p>{messages.settingsPlanned}</p>
      </section>
      <section aria-labelledby="notification-settings-title">
        <h3 id="notification-settings-title">{messages.notificationSettings}</h3>
        <p>{messages.settingsPlanned}</p>
      </section>
    </div> }
  ];

  return (
    <section className="settings-view" aria-labelledby="settings-title">
      <header className="settings-view__heading">
        <h2 id="settings-title">{messages.settings}</h2>
        <button className="contextual-back jl-button--tertiary" type="button" onClick={onBack}>
          <span aria-hidden="true">&#x2039;</span> {messages.backToProducts}
        </button>
      </header>
      <Tabs ariaLabel={messages.settingsSections} selectedId={selectedTab} tabs={tabs}
        onSelect={(id) => setSelectedTab(id as SettingsTab)} />
    </section>
  );
}

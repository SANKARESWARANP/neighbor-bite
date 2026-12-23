import type { ReactNode } from 'react';

interface SettingRowProps {
  title: ReactNode;
  description?: ReactNode;
  /** The control on the right: a switch, a button, a tag... */
  children?: ReactNode;
}

// One line of a settings card (.setting in the wireframe).
export function SettingRow({ title, description, children }: SettingRowProps) {
  return (
    <div className="setting-row">
      <div className="setting-row-text">
        <div className="setting-row-title">{title}</div>
        {description && <div className="setting-row-sub">{description}</div>}
      </div>
      {children && <div className="setting-row-ctl">{children}</div>}
    </div>
  );
}

export default SettingRow;

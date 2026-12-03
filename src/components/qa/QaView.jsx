'use client';

import { createContext, useContext } from 'react';

// The QA pages are also shown inside the admin portal, to watch what QA is doing. There they are read only
// (QA's actions only accept a QA user) and their links stay under /admin/qa.
const QA = { readOnly: false };
const ADMIN = { readOnly: true };
const QaViewContext = createContext(QA);

export const useQaView = () => useContext(QaViewContext);

export function AdminQaView({ children }) {
  return <QaViewContext.Provider value={ADMIN}>{children}</QaViewContext.Provider>;
}

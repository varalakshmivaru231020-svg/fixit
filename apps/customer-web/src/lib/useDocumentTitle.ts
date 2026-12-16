import * as React from 'react';
export function useDocumentTitle(title: string) {
  React.useEffect(() => {
    const prev = document.title;
    document.title = title ? `${title} · FixiT` : 'FixiT · Home services, booked in a minute';
    return () => { document.title = prev; };
  }, [title]);
}

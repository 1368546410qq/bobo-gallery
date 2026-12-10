import { useEffect, useRef, useState, type ReactNode } from "react";
import { specimenNo } from "./format";
import type { IndexGroup } from "./index-model";

type Props = {
  groups: IndexGroup[];
  currentId: string | null;
  choose: (id: string) => void;
  status: ReactNode;
};

export function IndexDrawer({ groups, currentId, choose, status }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(true);
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) dialog.current?.close(); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  useEffect(() => {
    if (opened) dialog.current?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: "nearest" });
  }, [opened]);

  return (
    <>
      <button
        className="catalog-drawer-trigger"
        type="button"
        disabled={!ready}
        aria-haspopup="dialog"
        aria-controls="catalog-index-drawer"
        aria-expanded={opened}
        onClick={() => {
          dialog.current?.showModal();
          setOpened(true);
        }}
      >索引</button>
      <dialog
        ref={dialog}
        id="catalog-index-drawer"
        className="catalog-drawer"
        aria-labelledby="catalog-drawer-title"
        onClose={() => setOpened(false)}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const { top, bottom, left, right } = event.currentTarget.getBoundingClientRect();
          if (event.clientY < top || event.clientY > bottom || event.clientX < left || event.clientX > right) {
            event.currentTarget.close();
          }
        }}
      >
        <header className="catalog-drawer-head">
          <h2 id="catalog-drawer-title">馆藏索引</h2>
          <button type="button" autoFocus onClick={() => dialog.current?.close()}>关闭</button>
        </header>
        <div className="catalog-drawer-body">
          {opened && (groups.length ? groups.map((group) => (
            <section key={group.key} className="catalog-drawer-group" aria-label={group.label}>
              <h3>{group.label}</h3>
              <div className="catalog-drawer-grid">
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={item.id === currentId ? "location" : undefined}
                    aria-label={`${specimenNo(item.index)}，${item.name}`}
                    onClick={() => {
                      dialog.current?.close();
                      choose(item.id);
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.thumb} alt="" loading="lazy" decoding="async" />
                    <span>{specimenNo(item.index)}</span>
                  </button>
                ))}
              </div>
            </section>
          )) : <div className="catalog-index-status" role="status">{status}</div>)}
        </div>
      </dialog>
    </>
  );
}

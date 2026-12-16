"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  FiFolder,
  FiFolderMinus,
  FiFile,
  FiLock,
  FiLogOut,
} from "react-icons/fi";
import { signOut, useSession } from "next-auth/react";
import type { Session } from "next-auth";
import { useRunCommand } from "@/lib/terminal/useRunCommand";
import { fetchCached } from "@/lib/terminal/cache";
import { quotePath } from "@/lib/terminal/paths";
import { useEventState } from "./event/EventState";
import PlayerCard from "./PlayerCard";

interface TreeNode {
  label: string;
  href?: string;
  command?: string;
  icon?: "folder" | "file" | "locked";
  children?: TreeNode[];
  solved?: boolean;
}

function TreeItem({
  node,
  depth = 0,
  pathname,
  onChoose,
}: {
  node: TreeNode;
  depth?: number;
  pathname: string;
  onChoose: () => void;
}) {
  const [isOpen, setIsOpen] = useState(depth === 0);
  const hasChildren = node.children && node.children.length > 0;
  const isActive = node.href === pathname || false;

  const router = useRouter();
  const run = useRunCommand();

  const icon = hasChildren ? (
    isOpen ? (
      <FiFolderMinus size={14} />
    ) : (
      <FiFolder size={14} />
    )
  ) : node.icon === "locked" ? (
    <FiLock size={14} />
  ) : (
    <FiFile size={14} />
  );

  const activate = (e: React.SyntheticEvent) => {
    if (hasChildren) {
      setIsOpen(!isOpen);
      return;
    }

    if (node.href) {
      e.preventDefault();
      router.push(node.href);
      onChoose();
      return;
    }

    if (node.command) {
      e.preventDefault();
      run(node.command, e.currentTarget);
      onChoose();
    }
  };

  const content = (
    <div
      className={`tree-item ${isActive ? "active" : ""} ${node.solved ? "solved" : ""} ${node.icon === "locked" ? "locked" : ""}`}
      onClick={activate}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        activate(e);
      }}
      role="button"
      tabIndex={0}
      aria-expanded={hasChildren ? isOpen : undefined}
    >
      <span className="tree-icon">{icon}</span>
      <span>{node.label}</span>
    </div>
  );

  return (
    <li>
      {content}
      {hasChildren && isOpen && (
        <ul className="file-tree">
          {node.children!.map((child) => (
            <TreeItem
              key={child.label}
              node={child}
              depth={depth + 1}
              pathname={pathname}
              onChoose={onChoose}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export default function Sidebar({
  session,
  open,
  onChoose,
}: {
  session: Session | null;
  /** Null until the person opens or closes it: the screen size decides. */
  open: boolean | null;
  /** Something was opened: on a phone the list gets out of the way. */
  onChoose: () => void;
}) {
  const pathname = usePathname();
  const run = useRunCommand();
  const isAdmin = !!session?.user?.isAdmin;

  const { status } = useSession();
  const [categories, setCategories] = useState<string[]>([]);

  // Content appears when the event starts, so the listing is read again then.
  const { config, clockOffset } = useEventState();
  const started =
    !config?.startTime ||
    Date.parse(config.startTime) <= Date.now() + clockOffset;

  // Real categories come from the (client-cached) challenge listing, so a
  // custom category created by the admin shows up without touching this file.
  useEffect(() => {
    if (status !== "authenticated") return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const load = (force: boolean) => {
      fetchCached("/api/challenges", force)
        .then((data) => {
          const cats = (data as { categories?: string[] }).categories;
          if (!cancelled) setCategories(cats ?? []);
        })
        .catch(() => {
          if (!cancelled) retry = setTimeout(() => load(true), 5000);
        });
    };
    load(started);
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [status, started]);

  const fileTree = useMemo<TreeNode[]>(
    () => [
      {
        label: "challenges",
        icon: "folder",
        command: "ls ~/challenges",
        children: categories.map((category) => ({
          label: category,
          icon: "folder" as const,
          command: `ls ${quotePath(`~/challenges/${category}`)}`,
        })),
      },
      { label: "scoreboard", icon: "file", command: "scoreboard" },
      { label: "rules", icon: "file", command: "rules" },
      ...(isAdmin
        ? [{ label: "admin", icon: "file" as const, href: "/admin" }]
        : []),
    ],
    [categories, isAdmin],
  );

  return (
    <aside id="sidebar" className="sidebar" data-open={open ?? undefined}>
      <PlayerCard
        onOpen={(from) => {
          run("perfil", from);
          onChoose();
        }}
      />
      <nav className="sidebar-content" aria-label="Archivos">
        <ul className="file-tree">
          {fileTree.map((node) => (
            <TreeItem
              key={node.label}
              node={node}
              pathname={pathname}
              onChoose={onChoose}
            />
          ))}
        </ul>
      </nav>
      <button
        type="button"
        className="sidebar-logout"
        onClick={() => void signOut({ callbackUrl: "/" })}
      >
        <FiLogOut size={14} />
        Cerrar sesión
      </button>
    </aside>
  );
}

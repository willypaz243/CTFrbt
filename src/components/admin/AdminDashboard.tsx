"use client";

import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import toast from "react-hot-toast";
import styles from "./AdminDashboard.module.css";
import UsersView from "./UsersView";
import TeamsView from "./TeamsView";
import GameConfiguration from "./GameConfiguration";
import RulesView from "./RulesView";
import SubmissionsView from "./SubmissionsView";
import LogsView from "./LogsView";
import LoadingSpinner from "../ui/LoadingSpinner";
import AdminTabs from "./AdminTabs";
import AdminHeader from "./AdminHeader";
import AnnouncementsView, { type Announcement } from "./AnnouncementsView";
import FleetView from "./FleetView";
import ChallengesManagement, {
  type Challenge,
  type ChallengeForm,
} from "./ChallengesManagement";
import type { FileVisibility } from "@/lib/uploads";

export default function AdminDashboard() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string>("challenges");
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);

  // New challenge form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<ChallengeForm>({
    title: "",
    description: "",
    points: 100,
    flag: "",
    category: "web",
    difficulty: "easy",
    link: "",
    hints: [],
    mode: "static",
    dockerfile: "",
    dynamicFlags: false,
  });
  const [creating, setCreating] = useState(false);
  const [formFiles, setFormFiles] = useState<File[]>([]);
  const [buildStatus, setBuildStatus] = useState<{
    state: string;
    log: string | null;
  } | null>(null);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [testBusyId, setTestBusyId] = useState<string | null>(null);
  const [rebuildBusyId, setRebuildBusyId] = useState<string | null>(null);

  const emptyForm: ChallengeForm = {
    title: "",
    description: "",
    points: 100,
    flag: "",
    category: "web",
    difficulty: "easy",
    link: "",
    hints: [],
    mode: "static",
    dockerfile: "",
    dynamicFlags: false,
  };

  // Announcement
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementContent, setAnnouncementContent] = useState("");
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);

  // Suggestions for the category input: the usual set plus anything already
  // in use, so custom categories are reusable without editing code.
  const categoryOptions = Array.from(
    new Set([
      "web",
      "crypto",
      "pwn",
      "forensics",
      "reverse",
      "misc",
      ...challenges.map((c) => c.category),
    ]),
  );

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/signin");
    if (status === "authenticated" && !session?.user?.isAdmin) router.push("/");
  }, [status, session, router]);

  const loadChallenges = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/challenges");
      const data = await res.json();
      setChallenges(data.challenges || []);
    } catch {
      toast.error("Failed to load challenges");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user?.isAdmin) loadChallenges();
  }, [session, loadChallenges]);

  const buildingIds = JSON.stringify(
    challenges
      .filter((item) => {
        const c = item.containerConfig;
        return (
          c &&
          (c.pendingState === "BUILDING" ||
            ["QUEUED", "BUILDING"].includes(c.buildState))
        );
      })
      .map((item) => item.id),
  );

  useEffect(() => {
    const ids: string[] = JSON.parse(buildingIds);
    if (!ids.length) return;
    let cancelled = false;
    let inFlight = false;
    let reportedError = false;
    const refreshBuilds = async () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        for (const id of ids) {
          if (cancelled) return;
          const response = await fetch(
            `/api/admin/challenges/${id}/container`,
            { cache: "no-store", signal: AbortSignal.timeout(10000) },
          );
          if (!response.ok) throw new Error("Could not refresh build status");
          const data = await response.json();
          if (cancelled) return;
          setChallenges((items) =>
            items.map((item) =>
              item.id === id ? { ...item, containerConfig: data.config } : item,
            ),
          );
        }
        reportedError = false;
      } catch {
        if (!cancelled && !reportedError)
          toast.error(
            "Could not refresh build status; retrying. Check the orchestrator.",
          );
        reportedError = true;
      } finally {
        inFlight = false;
      }
    };
    void refreshBuilds();
    const timer = window.setInterval(() => void refreshBuilds(), 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [buildingIds]);

  const createChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      let res: Response;
      if (formFiles.length > 0) {
        const formData = new FormData();
        formData.append("title", form.title);
        formData.append("description", form.description);
        formData.append("points", String(form.points));
        formData.append("flag", form.flag);
        formData.append("category", form.category);
        formData.append("difficulty", form.difficulty);
        if (form.link) formData.append("link", form.link);
        formData.append("mode", form.mode);
        formData.append("dynamicFlags", String(form.dynamicFlags));
        if (form.hints.length > 0) {
          formData.append("hints", JSON.stringify(form.hints));
        }
        formData.append(
          "purpose",
          form.mode === "dynamic" ? "BUILD" : "ATTACHMENT",
        );
        for (const file of formFiles) formData.append("file", file);
        res = await fetch("/api/admin/challenges", {
          method: "POST",
          body: formData,
        });
      } else {
        res = await fetch("/api/admin/challenges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error);
        return;
      }
      const challengeId = data.challenge.id as string;

      if (form.mode === "dynamic") {
        // Save the Dockerfile and kick off the image build, then poll it.
        const cfgRes = await fetch(
          `/api/admin/challenges/${challengeId}/container`,
          {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              dockerfile: form.dockerfile,
              flagContent: form.flag.trim() || null,
            }),
          },
        );
        const cfgData = await cfgRes.json();
        if (!cfgRes.ok) {
          toast.error(cfgData.error || "Failed to save Dockerfile");
          return;
        }
        for (const w of cfgData.warnings ?? []) {
          toast(`Dockerfile: ${w}`, { icon: "⚠️" });
        }
        const deadline = Date.now() + 10 * 60 * 1000;
        let finalState = cfgData.config.buildState as string;
        setBuildStatus({ state: finalState, log: null });
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 2000));
          const pollRes = await fetch(
            `/api/admin/challenges/${challengeId}/container`,
          );
          if (!pollRes.ok) break;
          const pollData = await pollRes.json();
          finalState = pollData.config.buildState as string;
          const log = pollData.config.buildLog as string | null;
          setBuildStatus({ state: finalState, log });
          if (finalState === "READY" || finalState === "FAILED") break;
        }
        if (finalState === "READY") {
          toast.success(`Challenge "${form.title}" created — image ready`);
        } else {
          toast.error(
            `Challenge "${form.title}" created — image build ${finalState}`,
          );
        }
      } else {
        toast.success(`Challenge "${form.title}" created`);
      }

      setShowForm(false);
      setForm(emptyForm);
      setBuildStatus(null);
      setFormFiles([]);
      loadChallenges();
    } catch {
      toast.error("Failed to create challenge");
    } finally {
      setCreating(false);
      setBuildStatus(null);
    }
  };

  const toggleChallenge = async (id: string, isActive: boolean) => {
    try {
      const res = await fetch(`/api/admin/challenges/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !isActive }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update challenge");
        return;
      }
      loadChallenges();
      toast.success(`Challenge ${!isActive ? "enabled" : "disabled"}`);
    } catch {
      toast.error("Failed to update challenge");
    }
  };

  const deleteChallenge = async (id: string, title: string) => {
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/admin/challenges/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to delete challenge");
        return;
      }
      loadChallenges();
      toast.success("Challenge deleted");
    } catch {
      toast.error("Failed to delete challenge");
    }
  };

  const uploadFiles = async (
    challengeId: string,
    files: File[],
    purpose: FileVisibility,
  ) => {
    setUploadingId(challengeId);
    try {
      const formData = new FormData();
      formData.append("purpose", purpose);
      for (const file of files) formData.append("file", file);
      const res = await fetch(`/api/admin/challenges/${challengeId}/files`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to upload files");
        return;
      }
      loadChallenges();
      toast.success(
        files.length === 1 ? "File uploaded" : `${files.length} files uploaded`,
      );
    } catch {
      toast.error("Failed to upload files");
    } finally {
      setUploadingId(null);
    }
  };

  const deleteFile = async (challengeId: string, fileId: string) => {
    try {
      const res = await fetch(
        `/api/admin/challenges/${challengeId}/files/${fileId}`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to delete file");
        return;
      }
      loadChallenges();
      toast.success("File deleted");
    } catch {
      toast.error("Failed to delete file");
    }
  };

  const startTest = async (challengeId: string) => {
    setTestBusyId(challengeId);
    try {
      const res = await fetch(
        `/api/admin/challenges/${challengeId}/test-instance`,
        { method: "POST" },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to start test instance");
        return;
      }
      loadChallenges();
      toast.success(
        data.config.testAccessUrl
          ? `Test instance running at ${data.config.testAccessUrl}`
          : "Test instance started",
      );
    } catch {
      toast.error("Failed to start test instance");
    } finally {
      setTestBusyId(null);
    }
  };

  const stopTest = async (challengeId: string) => {
    setTestBusyId(challengeId);
    try {
      const res = await fetch(
        `/api/admin/challenges/${challengeId}/test-instance`,
        { method: "DELETE" },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to stop test instance");
        return;
      }
      loadChallenges();
      toast.success("Test instance stopped");
    } catch {
      toast.error("Failed to stop test instance");
    } finally {
      setTestBusyId(null);
    }
  };

  const [ttlBusyId, setTtlBusyId] = useState<string | null>(null);

  const saveTtl = async (challengeId: string, ttlMinutes: number | null) => {
    setTtlBusyId(challengeId);
    try {
      const res = await fetch(
        `/api/admin/challenges/${challengeId}/container`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ttlMinutes }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save TTL");
        return data.error || "Failed to save TTL";
      }
      setChallenges((items) =>
        items.map((item) =>
          item.id === challengeId
            ? { ...item, containerConfig: data.config }
            : item,
        ),
      );
      toast.success("TTL saved");
      return null;
    } catch {
      toast.error("Failed to save TTL");
      return "Could not save TTL. Please retry.";
    } finally {
      setTtlBusyId(null);
    }
  };

  const rebuildDockerfile = async (challengeId: string, dockerfile: string) => {
    setRebuildBusyId(challengeId);
    try {
      const res = await fetch(
        `/api/admin/challenges/${challengeId}/container`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dockerfile }),
        },
      );
      const data = await res.json();
      if (data.config)
        setChallenges((items) =>
          items.map((item) =>
            item.id === challengeId
              ? { ...item, containerConfig: data.config }
              : item,
          ),
        );
      if (!res.ok) {
        toast.error(data.error || "Failed to save Dockerfile");
        return (
          data.error ||
          data.config?.pendingLog ||
          data.config?.buildLog ||
          "Failed to save Dockerfile"
        );
      }

      toast.success("Dockerfile saved — rebuilding image");
      return null;
    } catch {
      toast.error("Failed to save Dockerfile");
      return "Could not save Dockerfile. Check the connection and retry.";
    } finally {
      setRebuildBusyId(null);
    }
  };

  const [flagContentBusyId, setFlagContentBusyId] = useState<string | null>(
    null,
  );
  const [dynamicFlagsBusyId, setDynamicFlagsBusyId] = useState<string | null>(
    null,
  );

  const saveFlagContent = async (
    challengeId: string,
    flagContent: string | null,
  ) => {
    setFlagContentBusyId(challengeId);
    try {
      const res = await fetch(
        `/api/admin/challenges/${challengeId}/container`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ flagContent }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save flag content");
        return data.error || "Failed to save flag content";
      }
      setChallenges((items) =>
        items.map((item) =>
          item.id === challengeId
            ? { ...item, containerConfig: data.config }
            : item,
        ),
      );
      toast.success("Flag content saved");
      return null;
    } catch {
      toast.error("Failed to save flag content");
      return "Could not save flag content. Please retry.";
    } finally {
      setFlagContentBusyId(null);
    }
  };

  const toggleDynamicFlags = async (
    challengeId: string,
    dynamicFlags: boolean,
  ) => {
    setDynamicFlagsBusyId(challengeId);
    try {
      const res = await fetch(`/api/admin/challenges/${challengeId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dynamicFlags }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to update the challenge");
        return;
      }
      setChallenges((items) =>
        items.map((item) =>
          item.id === challengeId
            ? {
                ...item,
                dynamicFlags: data.challenge?.dynamicFlags ?? item.dynamicFlags,
              }
            : item,
        ),
      );
      toast.success(
        dynamicFlags ? "Per-team flags enabled" : "Per-team flags disabled",
      );
    } catch {
      toast.error("Network error");
    } finally {
      setDynamicFlagsBusyId(null);
    }
  };

  const createAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: announcementTitle,
          content: announcementContent,
        }),
      });
      if (!res.ok) {
        toast.error("Failed to create announcement");
        return;
      }
      toast.success("Announcement published");
      setAnnouncementTitle("");
      setAnnouncementContent("");
      loadAnnouncements();
    } catch {
      toast.error("Network error");
    }
  };

  const loadAnnouncements = useCallback(async () => {
    setAnnouncementsLoading(true);
    try {
      const res = await fetch("/api/admin/announcements");
      if (!res.ok) {
        toast.error("Failed to load announcements");
        return;
      }
      const data = await res.json();
      setAnnouncements(data.announcements || []);
    } catch {
      toast.error("Failed to load announcements");
    } finally {
      setAnnouncementsLoading(false);
    }
  }, []);

  const deleteAnnouncement = async (id: string, title: string) => {
    if (!confirm(`Delete announcement "${title}"? This cannot be undone.`))
      return;
    try {
      const res = await fetch(`/api/admin/announcements/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to delete announcement");
        return;
      }
      toast.success("Announcement deleted");
      loadAnnouncements();
    } catch {
      toast.error("Failed to delete announcement");
    }
  };

  useEffect(() => {
    if (session?.user?.isAdmin) loadAnnouncements();
  }, [session, loadAnnouncements]);

  const handleExportSettings = async () => {
    try {
      const res = await fetch("/api/admin/export");
      if (!res.ok) {
        toast.error("Failed to export data");
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ctfrbt-export-${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Data exported successfully");
    } catch {
      toast.error("Failed to export data");
    }
  };

  const handleExportZip = async () => {
    try {
      const res = await fetch("/api/admin/backup");
      if (!res.ok) {
        toast.error("Failed to create backup");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ctfrbt-backup-${new Date().toISOString().split("T")[0]}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Backup downloaded successfully");
    } catch {
      toast.error("Failed to create backup");
    }
  };

  const handleImportSettings = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      !confirm(
        "Importing data will update or create teams, users, and challenges. If the file contains announcements, existing announcements will be replaced. If it contains game configuration, the existing configuration will be replaced. Existing activity (submissions, scores, etc.) will be preserved. This cannot be undone. Are you sure?",
      )
    ) {
      e.target.value = "";
      return;
    }

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      const res = await fetch("/api/admin/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || "Failed to import data");
        return;
      }

      toast.success("Data imported successfully");
      loadChallenges();
    } catch {
      toast.error("Failed to import data - invalid file format");
    } finally {
      e.target.value = "";
    }
  };

  const handleRestoreBackup = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      !confirm(
        "Restoring a backup will replace the entire database and all uploaded files with the backup contents. This cannot be undone. Are you sure?",
      )
    ) {
      e.target.value = "";
      return;
    }

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("confirm", "true");

      const res = await fetch("/api/admin/backup", {
        method: "POST",
        body: formData,
      });

      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || "Failed to restore backup");
        return;
      }

      toast.success("Backup restored successfully");
      // The whole database and uploaded files were replaced, so reload to
      // drop every tab's cached data.
      window.setTimeout(() => window.location.reload(), 300);
    } catch {
      toast.error("Failed to restore backup - invalid file format");
    } finally {
      e.target.value = "";
    }
  };

  if (status === "loading" || loading) {
    return <LoadingSpinner />;
  }

  if (!session?.user?.isAdmin) return null;

  return (
    <div className={styles.dashboard}>
      <AdminHeader
        onImportSettings={handleImportSettings}
        onImportZip={handleRestoreBackup}
        onExportSettings={handleExportSettings}
        onExportZip={handleExportZip}
      />

      {/* Tab Navigation */}
      <AdminTabs
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
      />

      {/* Tab Content */}

      {/* Challenges Tab */}
      {activeTab === "challenges" && (
        <ChallengesManagement
          challenges={challenges}
          showForm={showForm}
          form={form}
          formFiles={formFiles}
          creating={creating}
          buildStatus={buildStatus}
          categoryOptions={categoryOptions}
          uploadingId={uploadingId}
          testBusyId={testBusyId}
          rebuildBusyId={rebuildBusyId}
          ttlBusyId={ttlBusyId}
          onToggleForm={() => setShowForm(!showForm)}
          onFormChange={setForm}
          onFormFilesChange={setFormFiles}
          onSubmit={createChallenge}
          onToggleChallenge={toggleChallenge}
          onDeleteChallenge={deleteChallenge}
          onUploadFiles={uploadFiles}
          onDeleteFile={deleteFile}
          onStartTest={startTest}
          onStopTest={stopTest}
          onRebuild={rebuildDockerfile}
          onSaveTtl={saveTtl}
          onToggleDynamicFlags={toggleDynamicFlags}
          dynamicFlagsBusyId={dynamicFlagsBusyId}
          onSaveFlagContent={saveFlagContent}
          flagContentBusyId={flagContentBusyId}
        />
      )}

      {/* Fleet Tab */}
      {activeTab === "fleet" && <FleetView />}

      {/* Users Tab */}
      {activeTab === "users" && <UsersView currentUserId={session?.user?.id} />}

      {/* Teams Tab */}
      {activeTab === "teams" && <TeamsView />}

      {/* Submissions Tab */}
      {activeTab === "submissions" && <SubmissionsView />}

      {/* Logs Tab */}
      {activeTab === "logs" && <LogsView />}

      {/* Announcements Tab */}
      {activeTab === "announcements" && (
        <AnnouncementsView
          title={announcementTitle}
          content={announcementContent}
          announcements={announcements}
          loading={announcementsLoading}
          onTitleChange={setAnnouncementTitle}
          onContentChange={setAnnouncementContent}
          onSubmit={createAnnouncement}
          onDelete={deleteAnnouncement}
        />
      )}

      {/* Game Configuration Tab */}
      {activeTab === "configuration" && (
        <>
          <GameConfiguration />

          <div className={`card ${styles.rulesCard}`}>
            <h2 className={styles.rulesTitle}>Rules</h2>
            <RulesView />
          </div>
        </>
      )}
    </div>
  );
}

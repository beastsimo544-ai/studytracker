import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatHours(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const authHeader = req.headers.get("authorization") || "";
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let supabaseAdmin;
  try {
    supabaseAdmin = getSupabaseAdmin();
  } catch {
    return NextResponse.json(
      { ok: false, skipped: "Supabase service role not configured" },
      { status: 500 }
    );
  }

  const weekAgoIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
  const todayDateStr = new Date().toISOString().slice(0, 10);
  const pageSize = 1000;

  const fetchAllSessions = async () => {
    const rows: Array<{
      user_id: string | null;
      duration: number | null;
      subject: string | null;
    }> = [];
    for (let pageIdx = 0; pageIdx < 50; pageIdx += 1) {
      const from = pageIdx * pageSize;
      const to = from + pageSize - 1;
      const res = await supabaseAdmin
        .from("study_sessions")
        .select("user_id, duration, subject")
        .gte("created_at", weekAgoIso)
        .range(from, to);
      if (res.error) {
        return { rows, error: res.error };
      }
      const batch = res.data || [];
      rows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return { rows, error: null };
  };

  const fetchAllExams = async () => {
    const rows: Array<{
      user_id: string | null;
      title: string | null;
      exam_date: string | null;
    }> = [];
    for (let pageIdx = 0; pageIdx < 25; pageIdx += 1) {
      const from = pageIdx * pageSize;
      const to = from + pageSize - 1;
      const res = await supabaseAdmin
        .from("exams")
        .select("user_id, title, exam_date")
        .gte("exam_date", todayDateStr)
        .order("exam_date", { ascending: true })
        .range(from, to);
      if (res.error) {
        break;
      }
      const batch = res.data || [];
      rows.push(...batch);
      if (batch.length < pageSize) break;
    }
    return rows;
  };

  const fetchAllUsers = async () => {
    const collected: Array<{ id: string; email?: string | null }> = [];
    for (let page = 1; page <= 25; page += 1) {
      const res = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage: pageSize,
      });
      if (res.error) break;
      const batch = res.data?.users || [];
      collected.push(...batch);
      if (batch.length < pageSize) break;
    }
    return collected;
  };

  const [sessionsRes, examRows, users] = await Promise.all([
    fetchAllSessions(),
    fetchAllExams(),
    fetchAllUsers(),
  ]);

  if (sessionsRes.error) {
    return NextResponse.json(
      { ok: false, error: sessionsRes.error.message },
      { status: 500 }
    );
  }

  const secondsByUser: Record<string, number> = {};
  const topSubjectByUser: Record<string, Record<string, number>> = {};
  for (const row of sessionsRes.rows) {
    const uid = String(row.user_id || "");
    const dur = Math.max(0, Number(row.duration) || 0);
    if (!uid || dur <= 0) continue;
    secondsByUser[uid] = (secondsByUser[uid] || 0) + dur;
    const subj = typeof row.subject === "string" ? row.subject : "Study";
    if (!topSubjectByUser[uid]) topSubjectByUser[uid] = {};
    topSubjectByUser[uid][subj] = (topSubjectByUser[uid][subj] || 0) + dur;
  }

  const nextExamByUser: Record<string, { title: string; exam_date: string }> = {};
  for (const row of examRows) {
    const uid = String(row.user_id || "");
    if (!uid || nextExamByUser[uid]) continue;
    nextExamByUser[uid] = {
      title: String(row.title || "Upcoming Exam"),
      exam_date: String(row.exam_date || ""),
    };
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "StudyTracker <hello@studyingtracker.com>";

  let sentCount = 0;
  let eligibleCount = 0;

  for (const authUser of users) {
    const email = authUser.email;
    const weekSecs = secondsByUser[authUser.id] || 0;
    if (!email || weekSecs < 60) continue;
    eligibleCount += 1;

    const subjMap = topSubjectByUser[authUser.id] || {};
    const topSubj =
      Object.entries(subjMap).sort((a, b) => b[1] - a[1])[0]?.[0] || "Study";
    const nextExam = nextExamByUser[authUser.id];

    if (!resendKey) continue;

    const safeTopSubj = escapeHtml(topSubj);
    const examLine = nextExam
      ? `<p>Next upcoming exam: <strong>${escapeHtml(nextExam.title)}</strong> (${escapeHtml(nextExam.exam_date)})</p>`
      : "";

    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [email],
          subject: `Your StudyTracker Weekly Recap: ${formatHours(weekSecs)} logged`,
          html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:20px"><h2>📊 Weekly Study Recap</h2><p>You logged <strong>${formatHours(weekSecs)}</strong> this week on StudyTracker.</p><p>Top subject: <strong>${safeTopSubj}</strong></p>${examLine}<p><a href="https://studyingtracker.com/dashboard">Open your Dashboard &rarr;</a></p></div>`,
        }),
      });
      if (resp.ok) sentCount += 1;
    } catch {
      // Continue remaining recipients
    }
  }

  return NextResponse.json({
    ok: true,
    eligibleUsers: eligibleCount,
    emailsSent: sentCount,
    dryRun: !resendKey,
  });
}

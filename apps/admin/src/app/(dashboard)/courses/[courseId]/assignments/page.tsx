import { Assignments, Content, type SetAssignmentData } from "@headless-lms/sdk";
import Link from "@/components/ui/link";
import { SettingsSurface } from "@/components/forms/settings-section";
import { requirePermission } from "@/lib/auth/server-permissions";
import { authHeaders } from "@/lib/api/server-call";
import { serverApi } from "@/lib/api/server";
import { AssignmentForm } from "./assignment-form";
import { GradeForm, ReopenAttempt } from "./grade-form";

type Assignment = SetAssignmentData["body"];
type Settings = { title?: string; published?: boolean; assignment?: Assignment };

export default async function AssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ activity?: string }>;
}) {
  const [{ courseId }, { activity: selectedId }] = await Promise.all([params, searchParams]);
  const { permissions } = await requirePermission(["courses:write", "courses:grade"], courseId);
  const canWrite = permissions.has("courses:write", courseId);
  const canGrade = permissions.has("courses:grade", courseId);
  const headers = await authHeaders();
  const [modules, activities] = await Promise.all([
    serverApi.moduleTree(courseId),
    Content.listActivities({ courseId }, headers),
  ]);
  const moduleTitles = new Map(modules.map((module) => [module.id, module.title]));
  const choices = activities
    .map((activity) => ({
      id: activity.id,
      module: moduleTitles.get(activity.moduleId),
      settings: (activity.settings ?? {}) as Settings,
    }))
    .filter((activity) => canWrite || activity.settings.assignment);
  const selected = choices.find((choice) => choice.id === selectedId) ?? choices[0];
  const attempts =
    selected?.settings.assignment && canGrade
      ? await Assignments.listAssignmentSubmissions(
          { activityId: selected.id },
          headers,
        )
      : [];
  const latest = new Map(attempts.map((attempt) => [attempt.orgUserId, attempt.attempt]));

  return (
    <section className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold text-ink">Assignments</h2>
      {choices.length === 0 && (
        <p className="text-sm text-ink-3">
          {canWrite
            ? "Add an activity in Content before setting up an assignment."
            : "This course has no assignments yet."}
        </p>
      )}
      <nav className="flex flex-wrap gap-3 text-sm" aria-label="Assignment activities">
        {choices.map(({ id, module, settings }) => (
          <Link
            key={id}
            href={`?activity=${encodeURIComponent(id)}`}
            aria-current={selected?.id === id ? "page" : undefined}
            className={
              selected?.id === id
                ? "font-semibold text-ink underline"
                : "text-ink-3 hover:underline"
            }
          >
            {module} / {settings.title || "Untitled activity"}
          </Link>
        ))}
      </nav>
      {selected && (
        <SettingsSurface>
          {canWrite && (
            <AssignmentForm
              key={selected.id}
              activityId={selected.id}
              assignment={selected.settings.assignment}
            />
          )}
          {selected.settings.assignment && canGrade && (
            <section className="flex flex-col gap-4">
              <h3 className="text-sm font-semibold text-ink">Submissions</h3>
              {attempts.length === 0 && <p className="text-sm text-ink-3">No submissions yet.</p>}
              {attempts.map((attempt) => (
                <details
                  key={`${attempt.orgUserId}-${attempt.attempt}`}
                  className="border-b border-line pb-3"
                >
                  <summary className="cursor-pointer font-medium text-ink">
                    {attempt.student} · Attempt {attempt.attempt} ·{" "}
                    {attempt.grade?.releasedAt
                      ? "Released"
                      : attempt.submittedAt
                        ? attempt.late
                          ? "Submitted late"
                          : "Submitted"
                        : "Open for submission"}
                  </summary>
                  <div className="flex flex-col gap-4 pt-4">
                    {attempt.submittedAt && (
                      <p className="text-sm text-ink-3">
                        Submitted{" "}
                        {new Date(attempt.submittedAt).toLocaleString("en-ZA", { timeZone: "UTC" })}{" "}
                        UTC
                      </p>
                    )}
                    {attempt.text && (
                      <p className="whitespace-pre-wrap text-sm text-ink-2">{attempt.text}</p>
                    )}
                    {attempt.files.map((file) => (
                      <a key={file.id} href={file.url} className="text-sm underline">
                        {file.filename}
                      </a>
                    ))}
                    {attempt.submittedAt && (
                      <>
                        {attempt.grade?.releasedAt ? (
                          <div className="flex flex-col gap-2">
                            <p className="font-semibold">
                              Result {attempt.grade.total}/{attempt.grade.maximum}
                            </p>
                            {attempt.assignment.criteria.map((criterion, index) => {
                              const level = criterion.levels[attempt.grade!.selections[index]!]!;
                              return (
                                <p key={index} className="text-sm">
                                  {criterion.label} · {level.label} ({level.points} points)
                                </p>
                              );
                            })}
                            <p className="whitespace-pre-wrap text-sm">{attempt.grade.feedback}</p>
                          </div>
                        ) : (
                          <GradeForm
                            key={attempt.revision}
                            activityId={selected.id}
                            attempt={attempt}
                          />
                        )}
                        {latest.get(attempt.orgUserId) === attempt.attempt && (
                          <ReopenAttempt activityId={selected.id} attempt={attempt} />
                        )}
                      </>
                    )}
                  </div>
                </details>
              ))}
            </section>
          )}
        </SettingsSurface>
      )}
    </section>
  );
}

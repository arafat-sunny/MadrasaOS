import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  CalendarDays,
  Clock,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import type {User as FirebaseUser} from 'firebase/auth';
import {
  callValidateRoutineConflictApi,
  createAcademicCalendarEvent,
  createClassRoutineSlot,
  deleteAcademicCalendarEvent,
  deleteClassRoutineSlot,
} from '../../services/erpService.ts';
import {detectRoutineConflict} from '../../lib/erpMath.ts';
import type {
  AcademicCalendarEvent,
  AcademicSection,
  AcademicYear,
  CalendarEventCategory,
  ClassRoutineSlot,
  JamatClass,
  RoutineDay,
  Subject,
  Teacher,
  TenantMembership,
} from '../../types/madrasa.ts';

const ROUTINE_DAYS: Array<{key: RoutineDay; label: string}> = [
  {key: 'saturday', label: 'Saturday'},
  {key: 'sunday', label: 'Sunday'},
  {key: 'monday', label: 'Monday'},
  {key: 'tuesday', label: 'Tuesday'},
  {key: 'wednesday', label: 'Wednesday'},
  {key: 'thursday', label: 'Thursday'},
];

interface TimetableCalendarPanelProps {
  mode: 'timetable' | 'calendar';
  tenantId: string;
  madrasaName: string;
  fbUser: FirebaseUser;
  membership: TenantMembership | null;
  canEdit: boolean;
  academicYears: AcademicYear[];
  classes: JamatClass[];
  sections: AcademicSection[];
  subjects: Subject[];
  teachers: Teacher[];
  routines: ClassRoutineSlot[];
  calendarEvents: AcademicCalendarEvent[];
  onRefresh: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const TimetableCalendarPanel: React.FC<TimetableCalendarPanelProps> = ({
  mode,
  tenantId,
  madrasaName,
  fbUser,
  membership,
  canEdit,
  academicYears,
  classes,
  sections,
  subjects,
  teachers,
  routines,
  calendarEvents,
  onRefresh,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);

  // Timetable state
  const [filterClassId, setFilterClassId] = useState(() => classes[0]?.id || '');
  const [classId, setClassId] = useState(() => classes[0]?.id || '');
  const [sectionId, setSectionId] = useState('');
  const [subjectId, setSubjectId] = useState(() => subjects[0]?.id || '');
  const [teacherId, setTeacherId] = useState(() => teachers[0]?.id || '');
  const [dayOfWeek, setDayOfWeek] = useState<RoutineDay>('saturday');
  const [startTime, setStartTime] = useState('08:30');
  const [endTime, setEndTime] = useState('09:15');
  const [roomNo, setRoomNo] = useState('');
  const [serverConflictMessages, setServerConflictMessages] = useState<string[]>([]);

  // Calendar state
  const [calTitle, setCalTitle] = useState('');
  const [calCategory, setCalCategory] = useState<CalendarEventCategory>('academic');
  const [calStart, setCalStart] = useState(() => new Date().toISOString().split('T')[0]);
  const [calEnd, setCalEnd] = useState('');
  const [calDesc, setCalDesc] = useState('');
  const [calPublic, setCalPublic] = useState(true);
  const [calFilterCategory, setCalFilterCategory] = useState<'all' | CalendarEventCategory>('all');

  useEffect(() => {
    if (!classId && classes.length > 0) setClassId(classes[0].id);
    if (!filterClassId && classes.length > 0) setFilterClassId(classes[0].id);
    if (!subjectId && subjects.length > 0) setSubjectId(subjects[0].id);
    if (!teacherId && teachers.length > 0) setTeacherId(teachers[0].id);
  }, [classes, subjects, teachers, classId, filterClassId, subjectId, teacherId]);

  const activeYear = useMemo(
    () => academicYears.find((y) => y.isCurrent) || academicYears[0],
    [academicYears],
  );

  const classSections = useMemo(
    () => sections.filter((s) => s.classId === classId && s.isActive),
    [sections, classId],
  );

  const liveConflict = useMemo(() => {
    if (!classId || !teacherId) return {hasConflict: false, conflicts: []};
    return detectRoutineConflict({
      candidate: {
        classId,
        sectionId: sectionId || undefined,
        teacherId,
        dayOfWeek,
        startTime,
        endTime,
        roomNo: roomNo || undefined,
      },
      existingSlots: routines,
    });
  }, [classId, sectionId, teacherId, dayOfWeek, startTime, endTime, roomNo, routines]);

  const filteredRoutines = useMemo(() => {
    return routines
      .filter((r) => (!filterClassId ? true : r.classId === filterClassId))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
  }, [routines, filterClassId]);

  const handleAddRoutineSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerConflictMessages([]);
    const cls = classes.find((c) => c.id === classId);
    const sec = classSections.find((s) => s.id === sectionId);
    const subj = subjects.find((s) => s.id === subjectId);
    const tch = teachers.find((t) => t.id === teacherId);

    if (!cls || !subj || !tch) {
      onNotify('error', 'Select Jamaat/Class, Subject, and Ustad.');
      return;
    }

    setBusy(true);
    try {
      const check = await callValidateRoutineConflictApi({
        fbUser,
        tenantId,
        membership,
        candidate: {
          classId: cls.id,
          sectionId: sec?.id,
          teacherId: tch.id,
          dayOfWeek,
          startTime,
          endTime,
          roomNo: roomNo.trim() || undefined,
        },
        existingSlots: routines,
      });

      if (check.hasConflict) {
        setServerConflictMessages(check.conflicts.map((c) => c.message));
        onNotify('error', check.conflicts[0]?.message || 'Routine conflict detected.');
        return;
      }

      await createClassRoutineSlot(tenantId, {
        academicYearId: activeYear?.id,
        classId: cls.id,
        jamatName: cls.nameEn,
        sectionId: sec?.id,
        sectionName: sec?.name,
        subjectId: subj.id,
        subjectName: subj.nameEn,
        teacherId: tch.id,
        teacherName: tch.fullName,
        dayOfWeek,
        startTime,
        endTime,
        roomNo: roomNo.trim() || undefined,
        isActive: true,
      });

      setRoomNo('');
      await onRefresh();
      onNotify('success', 'Class routine period scheduled.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to add routine slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitle.trim()) return;
    setBusy(true);
    try {
      await createAcademicCalendarEvent(
        tenantId,
        {
          title: calTitle.trim(),
          category: calCategory,
          startDate: calStart,
          endDate: calEnd || undefined,
          description: calDesc.trim() || undefined,
          isPublic: calPublic,
        },
        fbUser,
      );
      setCalTitle('');
      setCalDesc('');
      setCalEnd('');
      await onRefresh();
      onNotify('success', 'Calendar event added.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to create event.');
    } finally {
      setBusy(false);
    }
  };

  const filteredEvents = useMemo(() => {
    return calendarEvents.filter((ev) =>
      calFilterCategory === 'all' ? true : ev.category === calFilterCategory,
    );
  }, [calendarEvents, calFilterCategory]);

  if (mode === 'timetable') {
    const selectedClassName =
      classes.find((c) => c.id === filterClassId)?.nameEn || 'All Jamaats';

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Class Timetable & Weekly Routine</h2>
            <p className="text-xs text-slate-500">
              Schedule Saturday–Thursday periods with live & server-verified Ustad, Room, and Jamaat overlap detection.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Class Routine</span>
          </button>
        </div>

        {canEdit && (
          <form
            onSubmit={handleAddRoutineSlot}
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 no-print"
          >
            <h3 className="text-base font-semibold text-slate-900">Add Routine Period</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jamaat / Class</label>
                <select
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    setSectionId('');
                    setServerConflictMessages([]);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                <select
                  value={sectionId}
                  onChange={(e) => setSectionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">All Sections</option>
                  {classSections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Subject / Kitab</label>
                <select
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ustad / Teacher</label>
                <select
                  value={teacherId}
                  onChange={(e) => {
                    setTeacherId(e.target.value);
                    setServerConflictMessages([]);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {teachers
                    .filter((t) => t.status === 'active')
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.fullName}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Day of Week</label>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(e.target.value as RoutineDay)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {ROUTINE_DAYS.map((d) => (
                    <option key={d.key} value={d.key}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Room No (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Room-204"
                  value={roomNo}
                  onChange={(e) => setRoomNo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {(liveConflict.hasConflict || serverConflictMessages.length > 0) && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Schedule Conflict Detected</span>
                </div>
                <ul className="list-disc ps-5 space-y-0.5">
                  {(serverConflictMessages.length > 0
                    ? serverConflictMessages
                    : liveConflict.conflicts.map((c) => c.message)
                  ).map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || liveConflict.hasConflict}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>{busy ? 'Checking & Saving...' : 'Add Routine Slot'}</span>
            </button>
          </form>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-5 print-container space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {madrasaName} — Weekly Class Routine ({selectedClassName})
              </h3>
            </div>
            <div className="no-print">
              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium"
              >
                <option value="">All Jamaats</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ROUTINE_DAYS.map((day) => {
              const slots = filteredRoutines.filter((r) => r.dayOfWeek === day.key);
              return (
                <div key={day.key} className="rounded-lg border border-slate-200 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-bold text-emerald-950 uppercase tracking-wide">
                      {day.label}
                    </span>
                    <span className="text-[11px] font-mono-tabular text-slate-500">
                      {slots.length} period{slots.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  {slots.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">No periods scheduled.</p>
                  ) : (
                    <div className="space-y-2">
                      {slots.map((slot) => (
                        <div
                          key={slot.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {slot.subjectName}
                            </p>
                            <p className="text-[11px] text-slate-600 truncate">
                              {slot.teacherName}
                              {!filterClassId ? ` · ${slot.jamatName}` : ''}
                              {slot.sectionName ? ` (${slot.sectionName})` : ''}
                            </p>
                            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-mono-tabular text-emerald-900">
                              <Clock className="h-3 w-3" />
                              {slot.startTime}–{slot.endTime}
                              {slot.roomNo ? ` · Rm ${slot.roomNo}` : ''}
                            </p>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() =>
                                void deleteClassRoutineSlot(tenantId, slot.id)
                                  .then(onRefresh)
                                  .then(() => onNotify('success', 'Routine slot removed.'))
                              }
                              className="text-slate-400 hover:text-red-600 no-print shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ACADEMIC CALENDAR MODE
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Academic Calendar</h2>
          <p className="text-xs text-slate-500">
            Track examination dates, Hijri/National holidays, admission windows, and institutional programs.
          </p>
        </div>
      </div>

      {canEdit && (
        <form
          onSubmit={handleCreateCalendarEvent}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900">Add Calendar Event</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              placeholder="Event Title (e.g. Salana Exam Starts)"
              value={calTitle}
              onChange={(e) => setCalTitle(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={calCategory}
              onChange={(e) => setCalCategory(e.target.value as CalendarEventCategory)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="academic">Academic</option>
              <option value="exam">Examination</option>
              <option value="holiday">Holiday / Vacation</option>
              <option value="admission">Admission</option>
              <option value="institutional">Institutional Mahfil</option>
            </select>
            <input
              type="date"
              required
              value={calStart}
              onChange={(e) => setCalStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <input
              type="date"
              value={calEnd}
              onChange={(e) => setCalEnd(e.target.value)}
              placeholder="End Date (Optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
            />
            <input
              type="text"
              placeholder="Description / Notes"
              value={calDesc}
              onChange={(e) => setCalDesc(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={calPublic}
                onChange={(e) => setCalPublic(e.target.checked)}
                className="rounded border-slate-300 text-emerald-900"
              />
              <span>Visible on institution calendar</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-900 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              <span>Add Event</span>
            </button>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-emerald-800" />
            <h3 className="text-sm font-semibold text-slate-900">
              Scheduled Events ({filteredEvents.length})
            </h3>
          </div>
          <select
            value={calFilterCategory}
            onChange={(e) => setCalFilterCategory(e.target.value as 'all' | CalendarEventCategory)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
          >
            <option value="all">All Categories</option>
            <option value="academic">Academic</option>
            <option value="exam">Examination</option>
            <option value="holiday">Holiday</option>
            <option value="admission">Admission</option>
            <option value="institutional">Institutional</option>
          </select>
        </div>

        {filteredEvents.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No academic calendar events recorded.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredEvents.map((ev) => (
              <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs font-semibold text-emerald-900">
                      {ev.startDate}
                      {ev.endDate ? ` → ${ev.endDate}` : ''}
                    </span>
                    <span className="text-xs font-medium capitalize text-slate-500">
                      · {ev.category}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 mt-0.5">{ev.title}</p>
                  {ev.description && <p className="text-xs text-slate-600 mt-0.5">{ev.description}</p>}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      void deleteAcademicCalendarEvent(tenantId, ev.id)
                        .then(onRefresh)
                        .then(() => onNotify('success', 'Calendar event deleted.'))
                    }
                    className="text-slate-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

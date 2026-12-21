import React, {useMemo, useState} from 'react';
import type {User as FirebaseUser} from 'firebase/auth';
import {QRCodeSVG} from 'qrcode.react';
import {
  Ban,
  BadgeCheck,
  FileBadge2,
  IdCard,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  IssuedDocType,
  IssuedDocument,
  Student,
  Teacher,
  Tenant,
} from '../../types/madrasa.ts';
import {
  issueDocumentWithQr,
  revokeIssuedDocument,
} from '../../services/stage7Service.ts';
import {sanitizeSafeImageUrl} from '../../lib/rbac.ts';

interface Props {
  tenant: Tenant;
  user: FirebaseUser;
  students: Student[];
  teachers: Teacher[];
  documents: IssuedDocument[];
  canManage: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  notify: (msg: string, tone?: 'ok' | 'err') => void;
}

const DOC_TYPE_META: Record<
  IssuedDocType,
  {labelBn: string; labelEn: string; titleBn: string; titleEn: string; subject: 'student' | 'teacher'}
> = {
  student_id: {
    labelBn: 'ছাত্র আইডি কার্ড',
    labelEn: 'Student ID Card',
    titleBn: 'পরিচয়পত্র (তালেবে ইলম)',
    titleEn: 'STUDENT IDENTITY CARD',
    subject: 'student',
  },
  teacher_id: {
    labelBn: 'শিক্ষক আইডি কার্ড',
    labelEn: 'Teacher ID Card',
    titleBn: 'পরিচয়পত্র (উস্তাদ / স্টাফ)',
    titleEn: 'STAFF IDENTITY CARD',
    subject: 'teacher',
  },
  admit_card: {
    labelBn: 'পরীক্ষার প্রবেশপত্র',
    labelEn: 'Exam Admit Card',
    titleBn: 'প্রবেশপত্র',
    titleEn: 'EXAMINATION ADMIT CARD',
    subject: 'student',
  },
  testimonial: {
    labelBn: 'প্রশংসাপত্র',
    labelEn: 'Testimonial',
    titleBn: 'প্রশংসাপত্র',
    titleEn: 'TESTIMONIAL / CHARACTER CERTIFICATE',
    subject: 'student',
  },
  tc: {
    labelBn: 'ছাড়পত্র (TC)',
    labelEn: 'Transfer Certificate (TC)',
    titleBn: 'ছাড়পত্র / বদলী সনদ',
    titleEn: 'TRANSFER CERTIFICATE (TC)',
    subject: 'student',
  },
  faregeen_certificate: {
    labelBn: 'ফারেগীন সনদপত্র',
    labelEn: 'Faregeen Certificate',
    titleBn: 'ফারেগীন সনদপত্র (দাওরায়ে হাদিস / হিফজ)',
    titleEn: 'COMPLETION & FAREGEEN CERTIFICATE',
    subject: 'student',
  },
};

function getVerifyUrl(slug: string, code: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/madrasa/${encodeURIComponent(slug)}?verify=${encodeURIComponent(code)}`;
}

export const DocumentGeneratorManager: React.FC<Props> = ({
  tenant,
  user,
  students,
  teachers,
  documents,
  canManage,
  isAdmin,
  onRefresh,
  notify,
}) => {
  const today = new Date().toISOString().split('T')[0];
  const [subTab, setSubTab] = useState<'generate' | 'registry'>('generate');

  // Form state
  const [docType, setDocType] = useState<IssuedDocType>('student_id');
  const [subjectId, setSubjectId] = useState<string>(students[0]?.id || '');
  const [sessionLabel, setSessionLabel] = useState<string>('1446-1447H / 2025-26');
  const [examName, setExamName] = useState<string>('');
  const [examDate, setExamDate] = useState<string>(today);
  const [resultSummary, setResultSummary] = useState<string>('');
  const [remarks, setRemarks] = useState<string>('');
  const [issueDate, setIssueDate] = useState<string>(today);
  const [issuing, setIssuing] = useState(false);

  // Preview / print state
  const [previewDoc, setPreviewDoc] = useState<IssuedDocument | null>(null);

  // Registry filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<IssuedDocType | 'all'>('all');
  const [revokingDoc, setRevokingDoc] = useState<IssuedDocument | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [savingRevoke, setSavingRevoke] = useState(false);

  const meta = DOC_TYPE_META[docType];
  const isTeacherDoc = meta.subject === 'teacher';

  const activeSubjectList = useMemo(() => {
    if (isTeacherDoc) {
      return teachers.filter((t) => t.status !== 'archived');
    }
    return students.filter((s) => s.status !== 'archived');
  }, [isTeacherDoc, students, teachers]);

  const handleDocTypeChange = (next: IssuedDocType) => {
    setDocType(next);
    if (DOC_TYPE_META[next].subject === 'teacher') {
      setSubjectId(teachers.find((t) => t.status !== 'archived')?.id || '');
    } else {
      setSubjectId(students.find((s) => s.status !== 'archived')?.id || '');
    }
  };

  const filteredDocuments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (typeFilter !== 'all' && d.docType !== typeFilter) return false;
      if (!q) return true;
      return (
        d.subjectName.toLowerCase().includes(q) ||
        d.subjectCode.toLowerCase().includes(q) ||
        d.verificationCode.toLowerCase().includes(q) ||
        d.jamatOrDesignation.toLowerCase().includes(q)
      );
    });
  }, [documents, search, typeFilter]);

  const counts = useMemo(() => {
    const active = documents.filter((d) => !d.isRevoked).length;
    const revoked = documents.length - active;
    const idCards = documents.filter((d) => d.docType === 'student_id' || d.docType === 'teacher_id').length;
    const certs = documents.filter(
      (d) => d.docType === 'testimonial' || d.docType === 'tc' || d.docType === 'faregeen_certificate',
    ).length;
    return {active, revoked, idCards, certs};
  }, [documents]);

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setIssuing(true);
    try {
      if (isTeacherDoc) {
        const teacher = teachers.find((t) => t.id === subjectId);
        if (!teacher) throw new Error('একজন উস্তাদ / স্টাফ নির্বাচন করুন।');
        const created = await issueDocumentWithQr(tenant.id, user, {
          docType,
          subjectType: 'teacher',
          subjectId: teacher.id,
          subjectName: teacher.fullName,
          subjectCode: teacher.employeeCode,
          jamatOrDesignation: `${teacher.designation} • ${teacher.departmentName}`,
          sessionLabel,
          remarks,
          photoUrl: sanitizeSafeImageUrl(teacher.photoUrl, 60_000) || undefined,
          issueDate,
        });
        setPreviewDoc(created);
      } else {
        const student = students.find((s) => s.id === subjectId);
        if (!student) throw new Error('একজন ছাত্র নির্বাচন করুন।');
        const created = await issueDocumentWithQr(tenant.id, user, {
          docType,
          subjectType: 'student',
          subjectId: student.id,
          subjectName: student.nameBn ? `${student.nameBn} (${student.fullName})` : student.fullName,
          subjectCode: student.admissionNo,
          fatherName: student.fatherName,
          jamatOrDesignation: student.sectionName
            ? `${student.jamatName} (${student.sectionName})`
            : student.jamatName,
          sessionLabel,
          examName: docType === 'admit_card' ? examName : undefined,
          examDate: docType === 'admit_card' ? examDate : undefined,
          resultSummary: docType === 'faregeen_certificate' || docType === 'testimonial' ? resultSummary : undefined,
          remarks,
          photoUrl: sanitizeSafeImageUrl(student.photoUrl, 60_000) || undefined,
          issueDate,
        });
        setPreviewDoc(created);
      }
      await onRefresh();
      notify('QR কোডসহ সনদ/কার্ড সফলভাবে তৈরি ও সংরক্ষিত হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ডকুমেন্ট তৈরি করা যায়নি।', 'err');
    } finally {
      setIssuing(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokingDoc || !isAdmin) return;
    setSavingRevoke(true);
    try {
      await revokeIssuedDocument(tenant.id, revokingDoc.id, revokeReason || 'প্রশাসনিক কারণে বাতিল');
      setRevokingDoc(null);
      setRevokeReason('');
      await onRefresh();
      if (previewDoc?.id === revokingDoc.id) {
        setPreviewDoc({...previewDoc, isRevoked: true, revokedReason: revokeReason || 'প্রশাসনিক কারণে বাতিল'});
      }
      notify('ডকুমেন্টটি বাতিল (Revoked) করা হয়েছে।', 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'বাতিল করা যায়নি।', 'err');
    } finally {
      setSavingRevoke(false);
    }
  };

  const madrasaLogo = sanitizeSafeImageUrl(tenant.logoUrl, 60_000);

  const renderPrintableDocument = (docItem: IssuedDocument) => {
    const dMeta = DOC_TYPE_META[docItem.docType];
    const verifyUrl = getVerifyUrl(tenant.slug, docItem.verificationCode);
    const photo = sanitizeSafeImageUrl(docItem.photoUrl, 60_000);

    if (docItem.docType === 'student_id' || docItem.docType === 'teacher_id') {
      return (
        <div className="print-container mx-auto w-full max-w-[340px] rounded-xl border-2 border-emerald-800 bg-white overflow-hidden shadow-sm">
          <div className="bg-emerald-900 px-4 py-3 text-center text-white">
            <div className="flex items-center justify-center gap-2 mb-1">
              {madrasaLogo && (
                <img src={madrasaLogo} alt="" className="h-8 w-8 rounded-full object-cover border border-white/40 bg-white" />
              )}
              <div className="text-left">
                <p className="text-[11px] font-medium text-emerald-200 leading-tight">{tenant.nameAr}</p>
                <p className="text-sm font-bold leading-tight">{tenant.nameBn || tenant.nameEn}</p>
              </div>
            </div>
            <p className="text-[10px] tracking-wider uppercase text-emerald-100 mt-1">{dMeta.titleEn}</p>
          </div>
          <div className="p-4 text-center space-y-3">
            {docItem.isRevoked && (
              <div className="rounded bg-rose-50 border border-rose-300 py-1 text-xs font-semibold text-rose-700">
                বাতিলকৃত / REVOKED
              </div>
            )}
            <div className="mx-auto h-24 w-20 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center">
              {photo ? (
                <img src={photo} alt={docItem.subjectName} className="h-full w-full object-cover" />
              ) : (
                <IdCard className="h-8 w-8 text-slate-300" />
              )}
            </div>
            <div>
              <h4 className="text-base font-bold text-slate-900 leading-snug">{docItem.subjectName}</h4>
              <p className="text-xs font-medium text-emerald-800 mt-0.5">{docItem.jamatOrDesignation}</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-left text-xs space-y-1">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">{docItem.subjectType === 'teacher' ? 'কোড / ID:' : 'ভর্তি নং:'}</span>
                <span className="font-semibold text-slate-900 tabular-nums">{docItem.subjectCode}</span>
              </div>
              {docItem.fatherName && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">পিতা:</span>
                  <span className="font-medium text-slate-800">{docItem.fatherName}</span>
                </div>
              )}
              {docItem.sessionLabel && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">শিক্ষাবর্ষ:</span>
                  <span className="font-medium text-slate-800 tabular-nums">{docItem.sessionLabel}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">ইস্যু তারিখ:</span>
                <span className="font-medium text-slate-800 tabular-nums">{docItem.issueDate}</span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="text-left">
                <p className="text-[10px] text-slate-500 uppercase">যাচাই কোড</p>
                <p className="text-xs font-mono font-bold text-emerald-900 tabular-nums">{docItem.verificationCode}</p>
                <p className="text-[10px] text-slate-500 mt-2 border-t border-slate-300 pt-1">মুহতামিমের স্বাক্ষর</p>
              </div>
              <div className="p-1.5 rounded border border-slate-200 bg-white">
                <QRCodeSVG value={verifyUrl} size={68} level="M" />
              </div>
            </div>
          </div>
          <div className="bg-emerald-50 px-3 py-1.5 text-center text-[10px] text-emerald-900 border-t border-emerald-100">
            {tenant.district ? `${tenant.district} • ` : ''}{tenant.phone || tenant.email || tenant.slug}
          </div>
        </div>
      );
    }

    // Formal Admit Card / Testimonial / TC / Faregeen Certificate
    return (
      <div className="print-container w-full rounded-xl border-4 border-double border-emerald-900 bg-white p-6 md:p-8 space-y-5 shadow-sm">
        <div className="text-center border-b-2 border-emerald-800/20 pb-4 space-y-1">
          <p className="text-sm font-semibold text-emerald-800">بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ</p>
          <div className="flex items-center justify-center gap-3 pt-1">
            {madrasaLogo && (
              <img src={madrasaLogo} alt="" className="h-12 w-12 rounded-full object-cover border border-emerald-200" />
            )}
            <div>
              {tenant.nameAr && <p className="text-sm text-slate-600">{tenant.nameAr}</p>}
              <h3 className="text-xl md:text-2xl font-bold text-emerald-950">{tenant.nameBn || tenant.nameEn}</h3>
              <p className="text-xs text-slate-600">
                {[tenant.address, tenant.upazila, tenant.district].filter(Boolean).join(', ')}
                {tenant.boardAffiliation ? ` • ${tenant.boardAffiliation}` : ''}
              </p>
            </div>
          </div>
          <div className="pt-3">
            <span className="inline-block rounded-full border border-emerald-800 bg-emerald-50 px-5 py-1 text-sm font-bold text-emerald-950">
              {dMeta.titleBn} — {dMeta.titleEn}
            </span>
          </div>
        </div>

        {docItem.isRevoked && (
          <div className="rounded-lg bg-rose-50 border border-rose-300 px-4 py-2 text-center text-sm font-bold text-rose-700">
            সতর্কতা: এই সনদটি বাতিল (REVOKED) করা হয়েছে — {docItem.revokedReason || 'প্রশাসনিক সিদ্ধান্ত'}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs border-b border-slate-200 pb-3">
          <div>
            <span className="text-slate-500 block">সনদ / যাচাই নং</span>
            <span className="font-mono font-bold text-slate-900 tabular-nums">{docItem.verificationCode}</span>
          </div>
          <div>
            <span className="text-slate-500 block">ভর্তি নং</span>
            <span className="font-semibold text-slate-900 tabular-nums">{docItem.subjectCode}</span>
          </div>
          <div>
            <span className="text-slate-500 block">শিক্ষাবর্ষ</span>
            <span className="font-semibold text-slate-900 tabular-nums">{docItem.sessionLabel || '—'}</span>
          </div>
          <div>
            <span className="text-slate-500 block">ইস্যুর তারিখ</span>
            <span className="font-semibold text-slate-900 tabular-nums">{docItem.issueDate}</span>
          </div>
        </div>

        {docItem.docType === 'admit_card' ? (
          <div className="space-y-3 text-sm text-slate-800 leading-relaxed">
            <div className="grid sm:grid-cols-2 gap-3 rounded-lg bg-slate-50 border border-slate-200 p-4">
              <p><span className="text-slate-500">পরীক্ষার্থীর নাম:</span> <strong>{docItem.subjectName}</strong></p>
              <p><span className="text-slate-500">পিতার নাম:</span> <strong>{docItem.fatherName || '—'}</strong></p>
              <p><span className="text-slate-500">জামাত / শ্রেণি:</span> <strong>{docItem.jamatOrDesignation}</strong></p>
              <p><span className="text-slate-500">পরীক্ষার নাম:</span> <strong>{docItem.examName || 'বার্ষিক পরীক্ষা'}</strong></p>
              <p><span className="text-slate-500">পরীক্ষার তারিখ:</span> <strong className="tabular-nums">{docItem.examDate || docItem.issueDate}</strong></p>
              <p><span className="text-slate-500">রোল / ভর্তি নং:</span> <strong className="tabular-nums">{docItem.subjectCode}</strong></p>
            </div>
            <p className="text-xs text-slate-600">
              নির্দেশনা: পরীক্ষার হলে এই প্রবেশপত্রটি অবশ্যই সাথে আনতে হবে। যেকোনো অসদুপায় অবলম্বন শাস্তিযোগ্য অপরাধ।
              {docItem.remarks ? ` বিশেষ দ্রষ্টব্য: ${docItem.remarks}` : ''}
            </p>
          </div>
        ) : (
          <div className="space-y-3 text-sm md:text-base text-slate-800 leading-8">
            <p>
              এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, <strong>{docItem.subjectName}</strong>
              {docItem.fatherName ? <>, পিতা: <strong>{docItem.fatherName}</strong></> : null},
              ভর্তি নং: <strong className="tabular-nums">{docItem.subjectCode}</strong>, অত্র প্রতিষ্ঠানের{' '}
              <strong>{docItem.jamatOrDesignation}</strong> জামাতের একজন নিয়মিত ও আদর্শবান তালেবে ইলম ছিলেন।
            </p>
            {docItem.docType === 'tc' && (
              <p>
                তার অভিভাবকের আবেদনের প্রেক্ষিতে এবং যাবতীয় পাওনা পরিশোধ সাপেক্ষে তাকে এই ছাড়পত্র (Transfer Certificate) প্রদান করা হলো। আমরা তার উজ্জ্বল ভবিষ্যৎ ও দ্বীনি কামিয়াবী কামনা করি।
              </p>
            )}
            {docItem.docType === 'testimonial' && (
              <p>
                অধ্যয়নকালে তার আখলাক, চরিত্র, উপস্থিতি ও পড়াশোনার মান সন্তোষজনক ছিল।{' '}
                {docItem.resultSummary ? <>সর্বশেষ ফলাফল/তাকদীর: <strong>{docItem.resultSummary}</strong>। </> : null}
                আমরা তার দ্বীনি ও দুনিয়াবি জীবনের সার্বিক সাফল্য কামনা করি।
              </p>
            )}
            {docItem.docType === 'faregeen_certificate' && (
              <p>
                তিনি <strong>{docItem.sessionLabel || ''}</strong> শিক্ষাবর্ষে অত্র মাদ্রাসার{' '}
                <strong>{docItem.jamatOrDesignation}</strong> সফলতার সাথে সম্পন্ন করেছেন
                {docItem.resultSummary ? <> এবং <strong>{docItem.resultSummary}</strong> তাকদীর অর্জন করেছেন</> : null}।
                আল্লাহ তা‘আলা তাকে ইলমে নাফে ও আমলে সালেহের তৌফিক দান করুন। আমীন।
              </p>
            )}
            {docItem.remarks && (
              <p className="text-xs text-slate-600 italic">মন্তব্য: {docItem.remarks}</p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-6 pt-8">
          <div className="text-center min-w-[140px]">
            <div className="border-t border-slate-400 pt-1.5 text-xs font-medium text-slate-700">
              নাযিমে তা‘লীমাত
            </div>
          </div>
          <div className="flex flex-col items-center gap-1">
            <div className="p-2 rounded-lg border border-slate-200 bg-white">
              <QRCodeSVG value={verifyUrl} size={76} level="M" />
            </div>
            <span className="text-[10px] font-mono text-slate-500">স্ক্যান করে যাচাই করুন</span>
          </div>
          <div className="text-center min-w-[140px]">
            <div className="border-t border-slate-400 pt-1.5 text-xs font-medium text-slate-700">
              মুহতামিম / অধ্যক্ষ
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileBadge2 className="h-5 w-5 text-emerald-700" />
            আইডি কার্ড, প্রবেশপত্র ও সনদপত্র (QR যাচাইসহ)
          </h2>
          <p className="text-sm text-slate-600">
            ছাত্র/শিক্ষক আইডি কার্ড, প্রবেশপত্র, প্রশংসাপত্র, ছাড়পত্র (TC) ও ফারেগীন সনদপত্র তৈরি ও পাবলিক QR ভেরিফিকেশন।
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('generate')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'generate'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            নতুন তৈরি ও প্রিন্ট
          </button>
          <button
            type="button"
            onClick={() => setSubTab('registry')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition ${
              subTab === 'registry'
                ? 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            ইস্যুকৃত তালিকা ({documents.length})
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">সক্রিয় ডকুমেন্ট</p>
          <p className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">{counts.active}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">আইডি কার্ড</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{counts.idCards}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">সনদ / প্রশংসাপত্র / TC</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{counts.certs}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">বাতিলকৃত (Revoked)</p>
          <p className="mt-1 text-2xl font-bold text-rose-600 tabular-nums">{counts.revoked}</p>
        </div>
      </div>

      {subTab === 'generate' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          <form
            onSubmit={handleIssue}
            className="no-print lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <QrCode className="h-4 w-4 text-emerald-700" />
              ডকুমেন্ট নির্বাচন ও তথ্য
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ডকুমেন্টের ধরন</label>
              <select
                value={docType}
                onChange={(e) => handleDocTypeChange(e.target.value as IssuedDocType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {(Object.keys(DOC_TYPE_META) as IssuedDocType[]).map((k) => (
                  <option key={k} value={k}>
                    {DOC_TYPE_META[k].labelBn} ({DOC_TYPE_META[k].labelEn})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {isTeacherDoc ? 'উস্তাদ / স্টাফ নির্বাচন' : 'ছাত্র নির্বাচন'}
              </label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">-- নির্বাচন করুন --</option>
                {activeSubjectList.map((item) => {
                  if (isTeacherDoc) {
                    const t = item as Teacher;
                    return (
                      <option key={t.id} value={t.id}>
                        {t.employeeCode} — {t.fullName} ({t.designation})
                      </option>
                    );
                  }
                  const s = item as Student;
                  return (
                    <option key={s.id} value={s.id}>
                      {s.admissionNo} — {s.nameBn || s.fullName} ({s.jamatName})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">শিক্ষাবর্ষ / সেশন</label>
                <input
                  type="text"
                  value={sessionLabel}
                  onChange={(e) => setSessionLabel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ইস্যু তারিখ</label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            {docType === 'admit_card' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">পরীক্ষার নাম</label>
                  <input
                    type="text"
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    placeholder="যেমন: বার্ষিক পরীক্ষা"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">পরীক্ষার তারিখ</label>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {(docType === 'testimonial' || docType === 'faregeen_certificate') && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ফলাফল / তাকদীর (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={resultSummary}
                  onChange={(e) => setResultSummary(e.target.value)}
                  placeholder="যেমন: মুমতাজ / জায়্যিদ জিদ্দান"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">মন্তব্য / নির্দেশনা (ঐচ্ছিক)</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {canManage ? (
              <button
                type="submit"
                disabled={issuing || !subjectId}
                className="w-full rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                {issuing ? 'তৈরি হচ্ছে...' : 'ইস্যু ও QR কোড জেনারেট করুন'}
              </button>
            ) : (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                নতুন কার্ড বা সনদ ইস্যু করতে প্রশাসনিক অনুমতি প্রয়োজন।
              </p>
            )}
          </form>

          <div className="lg:col-span-3 space-y-3">
            {previewDoc ? (
              <>
                <div className="no-print flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
                  <div className="flex items-center gap-2 text-xs text-emerald-900">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    <span>
                      যাচাই কোড: <strong className="font-mono">{previewDoc.verificationCode}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <Printer className="h-3.5 w-3.5" /> প্রিন্ট করুন
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(null)}
                      className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                      aria-label="Close preview"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                {renderPrintableDocument(previewDoc)}
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center space-y-2">
                <BadgeCheck className="mx-auto h-10 w-10 text-slate-300" />
                <p className="text-sm font-medium text-slate-700">এখনো কোনো ডকুমেন্ট প্রিভিউ খোলা হয়নি</p>
                <p className="text-xs text-slate-500">
                  বাম পাশ থেকে ফর্ম পূরণ করে ইস্যু করুন অথবা ইস্যুকৃত তালিকা থেকে যেকোনো ডকুমেন্ট প্রিন্ট করুন।
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'registry' && (
        <div className="no-print space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="নাম, কোড বা ভেরিফিকেশন কোড খুঁজুন..."
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as IssuedDocType | 'all')}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="all">সব ধরন</option>
              {(Object.keys(DOC_TYPE_META) as IssuedDocType[]).map((k) => (
                <option key={k} value={k}>
                  {DOC_TYPE_META[k].labelBn}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">যাচাই কোড</th>
                  <th className="px-4 py-3 font-semibold">ধরন</th>
                  <th className="px-4 py-3 font-semibold">নাম ও জামাত/পদবি</th>
                  <th className="px-4 py-3 font-semibold">ইস্যু তারিখ</th>
                  <th className="px-4 py-3 font-semibold">অবস্থা</th>
                  <th className="px-4 py-3 font-semibold text-right">পদক্ষেপ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocuments.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-emerald-900 tabular-nums">
                      {d.verificationCode}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{DOC_TYPE_META[d.docType].labelBn}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{d.subjectName}</p>
                      <p className="text-xs text-slate-500">
                        {d.subjectCode} • {d.jamatOrDesignation}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">{d.issueDate}</td>
                    <td className="px-4 py-3">
                      {d.isRevoked ? (
                        <span className="inline-flex rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          বাতিল
                        </span>
                      ) : (
                        <span className="inline-flex rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          বৈধ
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewDoc(d);
                          setSubTab('generate');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Printer className="h-3.5 w-3.5" /> দেখুন / প্রিন্ট
                      </button>
                      {isAdmin && !d.isRevoked && (
                        <button
                          type="button"
                          onClick={() => setRevokingDoc(d)}
                          className="inline-flex items-center gap-1 rounded border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                        >
                          <Ban className="h-3.5 w-3.5" /> বাতিল
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredDocuments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">
                      কোনো ইস্যুকৃত ডকুমেন্ট পাওয়া যায়নি।
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Print-only mirror when registry triggered or clean print */}
      {revokingDoc && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-5 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">ডকুমেন্ট বাতিল (Revoke) নিশ্চিতকরণ</h3>
            <p className="text-xs text-slate-600">
              কোড <strong className="font-mono">{revokingDoc.verificationCode}</strong> ({revokingDoc.subjectName}) বাতিল করলে QR যাচাইয়ে এটি অবৈধ হিসেবে দেখাবে।
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">বাতিলের কারণ</label>
              <input
                type="text"
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                placeholder="যেমন: তথ্য সংশোধন / পুনঃইস্যু"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setRevokingDoc(null);
                  setRevokeReason('');
                }}
                className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                ফিরে যান
              </button>
              <button
                type="button"
                onClick={handleConfirmRevoke}
                disabled={savingRevoke}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {savingRevoke ? 'বাতিল হচ্ছে...' : 'বাতিল নিশ্চিত করুন'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

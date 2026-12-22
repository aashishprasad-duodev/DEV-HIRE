import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Search, BriefcaseBusiness, Moon, Sun, ArrowUpRight, UserRound, LogOut, Bell } from 'lucide-react';
import './styles.css';

const API = 'http://localhost:5000';
const demoJobs = [
  { _id: 'demo-1', title: 'Frontend Engineer', location: 'Remote · India', workplace: 'REMOTE', skills: ['React', 'TypeScript'], description: 'Build thoughtful interfaces for product teams.' },
  { _id: 'demo-2', title: 'Node.js Developer', location: 'Pune, India', workplace: 'ONSITE', skills: ['Node.js', 'MongoDB'], description: 'Build dependable APIs and services.' }
];
const call = (path, options = {}) => fetch(`${API}${path}`, { credentials: 'include', headers: { 'Content-Type': 'application/json' }, ...options }).then(async response => {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || 'Request failed');
  return body;
});

function App() {
  const [page, setPage] = useState('home');
  const [theme, setTheme] = useState(localStorage.getItem('devhire-theme') || 'DARK');
  const [q, setQ] = useState('');
  const [jobs, setJobs] = useState(demoJobs);
  const [filters, setFilters] = useState({ location: '', workplace: '', employmentType: '', minSalary: '', minExperience: '', postedWithin: '' });
  const [pageNumber, setPageNumber] = useState(1);
  const [jobCount, setJobCount] = useState(demoJobs.length);
  const [jobPages, setJobPages] = useState(1);
  const [account, setAccount] = useState(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [form, setForm] = useState({ bio: '', location: '', skills: '', resumeUrl: '', portfolioUrl: '' });
  const [jobForm, setJobForm] = useState({ title: '', description: '', location: '', workplace: 'REMOTE', employmentType: 'FULL_TIME', skills: '', salaryMin: '', salaryMax: '', experienceYears: '', status: 'DRAFT' });
  const [myJobs, setMyJobs] = useState([]);
  const [editingJob, setEditingJob] = useState(null);
  const [notice, setNotice] = useState('');
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState(null);
  const [applicationForm, setApplicationForm] = useState({ resumeUrl: '', coverNote: '' });
  const [applications, setApplications] = useState([]);
  const [applicationStatus, setApplicationStatus] = useState('');
  const [applicationPage, setApplicationPage] = useState(1);
  const [applicationCount, setApplicationCount] = useState(0);
  const [applicationPages, setApplicationPages] = useState(1);
  const [applicantJob, setApplicantJob] = useState(null);

  useEffect(() => { call('/api/auth/me').then(result => {
    setAccount(result.data); setOauthConfigured(result.oauthConfigured);
    if (result.data?.profile) {
      const p = result.data.profile;
      setForm({ bio: p.bio || '', location: p.location || '', skills: (p.skills || []).join(', '), resumeUrl: p.resumeUrl || '', portfolioUrl: p.portfolioUrl || '' });
      if (p.theme && p.theme !== 'SYSTEM') setTheme(p.theme);
    }
  }).catch(() => setNotice('The API is unavailable. Start the server to sign in.')); }, []);
  useEffect(() => { localStorage.setItem('devhire-theme', theme); }, [theme]);
  useEffect(() => {
    const params = new URLSearchParams({ q, page: String(pageNumber), limit: '9' });
    Object.entries(filters).forEach(([key, value]) => { if (value !== '') params.set(key, value); });
    call(`/api/jobs?${params}`).then(result => { setJobs(result.data); setJobCount(result.count); setJobPages(Math.max(result.pages, 1)); }).catch(() => { const found = demoJobs.filter(job => `${job.title} ${job.location}`.toLowerCase().includes(q.toLowerCase())); setJobs(found); setJobCount(found.length); setJobPages(1); });
  }, [q, filters, pageNumber]);
  useEffect(() => { if (page === 'posted' && account) call('/api/jobs/mine').then(result => setMyJobs(result.data)).catch(error => setNotice(error.message)); }, [page, account]);

  async function switchTheme() {
    const next = theme === 'DARK' ? 'LIGHT' : 'DARK'; setTheme(next);
    if (account) try { await call('/api/profile', { method: 'PATCH', body: JSON.stringify({ theme: next }) }); } catch { setNotice('Theme saved on this device. Profile sync failed.'); }
  }
  async function saveProfile(event) {
    event.preventDefault(); setNotice('');
    try {
      const payload = { ...form, skills: form.skills.split(',').map(s => s.trim()).filter(Boolean), theme };
      const result = await call('/api/profile', { method: 'PATCH', body: JSON.stringify(payload) });
      setAccount(current => ({ ...current, profile: result.data })); setNotice('Profile saved.');
    } catch (error) { setNotice(error.message); }
  }
  async function logout() {
    try { await call('/api/auth/logout', { method: 'POST' }); setAccount(null); setPage('home'); setNotice('Signed out.'); }
    catch (error) { setNotice(error.message); }
  }
  async function saveJob(event) {
    event.preventDefault();
    const payload = { ...jobForm, skills: jobForm.skills.split(',').map(s => s.trim()).filter(Boolean), salaryMin: jobForm.salaryMin === '' ? undefined : Number(jobForm.salaryMin), salaryMax: jobForm.salaryMax === '' ? undefined : Number(jobForm.salaryMax), experienceYears: jobForm.experienceYears === '' ? undefined : Number(jobForm.experienceYears) };
    try {
      await call(editingJob ? `/api/jobs/${editingJob}` : '/api/jobs', { method: editingJob ? 'PATCH' : 'POST', body: JSON.stringify(payload) });
      const me = await call('/api/auth/me'); setAccount(me.data);
      const result = await call('/api/jobs/mine'); setMyJobs(result.data); setEditingJob(null);
      setJobForm({ title: '', description: '', location: '', workplace: 'REMOTE', employmentType: 'FULL_TIME', skills: '', salaryMin: '', salaryMax: '', experienceYears: '', status: 'DRAFT' });
      setNotice('Job saved.');
    } catch (error) { setNotice(error.message); }
  }
  async function updateJob(job, changes) {
    try { await call(`/api/jobs/${job._id}`, { method: 'PATCH', body: JSON.stringify(changes) }); setMyJobs((await call('/api/jobs/mine')).data); setJobs((await call(`/api/jobs?q=${encodeURIComponent(q)}`)).data); }
    catch (error) { setNotice(error.message); }
  }
  async function openJob(jobId) {
    try { const result = await call(`/api/jobs/${jobId}`); setSelectedJob(result.data); setApplicationForm({ resumeUrl: account?.profile?.resumeUrl || '', coverNote: '' }); setPage('detail'); }
    catch (error) { setNotice(error.message); }
  }
  async function apply(event) {
    event.preventDefault();
    if (!account) { setNotice('Sign in with Google to apply.'); return; }
    try { await call(`/api/jobs/${selectedJob._id}/applications`, { method: 'POST', body: JSON.stringify(applicationForm) }); setNotice('Application submitted.'); setPage('applied'); }
    catch (error) { setNotice(error.message); }
  }
  async function showApplicants(job) {
    try { const result = await call(`/api/jobs/${job._id}/applications`); setApplications(result.data); setApplicantJob(job); }
    catch (error) { setNotice(error.message); }
  }
  async function openNotification(item) {
    try {
      if (!item.readAt) await call(`/api/notifications/${item._id}/read`, { method: 'PATCH' });
      setNotifications(current => current.map(notification => notification._id === item._id ? { ...notification, readAt: new Date().toISOString() } : notification));
      if (!item.readAt) setUnreadNotifications(count => Math.max(0, count - 1));
      setNotificationsOpen(false); setPage('applied'); setQ(''); setApplicationStatus(''); setApplicationPage(1);
    } catch (error) { setNotice(error.message); }
  }
  useEffect(() => { if (page === 'applied' && account) { const params = new URLSearchParams({ q, page: String(applicationPage), limit: '10' }); if (applicationStatus) params.set('status', applicationStatus); call(`/api/applications/mine?${params}`).then(result => { setApplications(result.data); setApplicationCount(result.count); setApplicationPages(Math.max(result.pages, 1)); }).catch(error => setNotice(error.message)); } }, [page, account, q, applicationStatus, applicationPage]);
  useEffect(() => { if (account) call('/api/notifications/mine').then(result => { setNotifications(result.data); setUnreadNotifications(result.unreadCount); }).catch(error => setNotice(error.message)); else { setNotifications([]); setUnreadNotifications(0); } }, [account]);
  const login = () => { if (oauthConfigured) window.location.assign(`${API}/api/auth/google`); else setNotice('Google sign-in needs a client ID and secret in server/.env.'); };

  return <div className={theme === 'DARK' ? 'app dark' : 'app'}>
    <nav><div className="brand" onClick={() => setPage('home')}><span className="mark"><BriefcaseBusiness size={17}/></span> DEV-HIRE</div>
      <div className="navlinks"><a className={page === 'home' ? 'active' : ''} onClick={() => setPage('home')}>Home</a><a onClick={() => setPage('applied')}>Applied jobs</a><a onClick={() => setPage('posted')}>Post a job</a></div>
      <div className="actions"><button className="icon notification-trigger" aria-label={`Notifications, ${unreadNotifications} unread`} onClick={async () => { setNotificationsOpen(open => !open); try { const result = await call("/api/notifications/mine"); setNotifications(result.data); setUnreadNotifications(result.unreadCount); } catch(error) { setNotice(error.message); } }}><Bell size={17}/>{unreadNotifications > 0 && <span>{unreadNotifications}</span>}</button><button className="icon" aria-label="Toggle theme" onClick={switchTheme}>{theme === 'DARK' ? <Sun size={18}/> : <Moon size={18}/>}</button><button className="avatar" aria-label="Open profile" onClick={() => setPage('profile')}>{account?.user?.avatarUrl ? <img src={account.user.avatarUrl} alt=""/> : <UserRound size={18}/>}</button></div></nav>{notificationsOpen && <section className="notification-panel"><div className="applicant-head"><h2>Notifications</h2><button className="secondary" onClick={() => setNotificationsOpen(false)}>Close</button></div>{notifications.length ? notifications.map(item => <button className={`notification-item ${item.readAt ? "read" : "unread"}`} key={item._id} onClick={() => openNotification(item)}><strong>{item.title}</strong><span>{item.message}</span><small>{new Date(item.createdAt).toLocaleString()}</small></button>) : <p>No notifications yet.</p>}</section>}
    {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice('')}>×</button></div>}
    <main>{page === 'home' ? <><section className="hero"><p className="eyebrow">A better way to find your next move</p><h1>Work that feels<br/><em>worthwhile.</em></h1><p className="intro">Find meaningful opportunities with teams building what’s next.</p><div className="search"><Search size={19}/><input value={q} onChange={event => { setQ(event.target.value); setPageNumber(1); }} placeholder="Search roles, skills, or companies"/><button>Search</button></div></section><section className="list"><div className="listhead"><div><p className="eyebrow">Curated for you</p><h2>Open opportunities <span>{jobCount}</span></h2></div></div><div className="job-filters"><label>Location<input value={filters.location} onChange={e => { setFilters({...filters,location:e.target.value}); setPageNumber(1); }} placeholder="City or region"/></label><label>Workplace<select value={filters.workplace} onChange={e => { setFilters({...filters,workplace:e.target.value}); setPageNumber(1); }}><option value="">Any</option><option value="REMOTE">Remote</option><option value="HYBRID">Hybrid</option><option value="ONSITE">On site</option></select></label><label>Employment<select value={filters.employmentType} onChange={e => { setFilters({...filters,employmentType:e.target.value}); setPageNumber(1); }}><option value="">Any</option><option value="FULL_TIME">Full time</option><option value="PART_TIME">Part time</option><option value="CONTRACT">Contract</option><option value="INTERNSHIP">Internship</option></select></label><label>Minimum salary<input type="number" min="0" value={filters.minSalary} onChange={e => { setFilters({...filters,minSalary:e.target.value}); setPageNumber(1); }}/></label><label>Experience up to<select value={filters.minExperience} onChange={e => { setFilters({...filters,minExperience:e.target.value}); setPageNumber(1); }}><option value="">Any</option>{[0,1,2,3,5,8,10].map(n=><option key={n} value={n}>{n} years</option>)}</select></label><label>Posted<select value={filters.postedWithin} onChange={e => { setFilters({...filters,postedWithin:e.target.value}); setPageNumber(1); }}><option value="">Any time</option><option value="1">Past day</option><option value="7">Past week</option><option value="30">Past month</option></select></label><button className="secondary" onClick={() => { setFilters({location:'',workplace:'',employmentType:'',minSalary:'',minExperience:'',postedWithin:''}); setQ(''); setPageNumber(1); }}>Clear filters</button></div>{jobs.length ? <div className="grid">{jobs.map(job => <article className="job" key={job._id}><div className="jobtop"><div className="companylogo">DH</div><span className="type">{job.workplace || 'REMOTE'}</span></div><h3>{job.title}</h3><p className="company">DEV-HIRE · {job.location}</p><p className="desc">{job.description}</p><div className="tags">{(job.skills || []).map(skill => <span key={skill}>{skill}</span>)}</div><button className="apply" onClick={() => openJob(job._id)}>View role <ArrowUpRight size={15}/></button></article>)}</div> : <p>No published jobs match these filters.</p>}<div className="pagination"><button className="secondary" disabled={pageNumber<=1} onClick={()=>setPageNumber(pageNumber-1)}>Previous</button><span>Page {pageNumber} of {jobPages}</span><button className="secondary" disabled={pageNumber>=jobPages} onClick={()=>setPageNumber(pageNumber+1)}>Next</button></div></section></> : page === 'profile' ? <section className="workspace"><p className="eyebrow">Your account</p><h1>Profile<span className="serif">.</span></h1>{account ? <><div className="identity"><div className="identity-icon">{account.user.avatarUrl ? <img src={account.user.avatarUrl} alt=""/> : <UserRound/>}</div><div><strong>{account.user.displayName}</strong><p>{account.user.email} · {account.user.isHirer ? 'HIRER' : account.user.accountRole}</p></div><button className="secondary" onClick={logout}><LogOut size={15}/> Sign out</button></div><form onSubmit={saveProfile} className="profile-form"><label>Bio<textarea value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })}/></label><label>Location<input value={form.location} onChange={e => setForm({ ...form, location: e.target.value })}/></label><label>Skills <small>comma separated</small><input value={form.skills} onChange={e => setForm({ ...form, skills: e.target.value })}/></label><label>Resume URL<input type="url" value={form.resumeUrl} onChange={e => setForm({ ...form, resumeUrl: e.target.value })}/></label><label>Portfolio URL<input type="url" value={form.portfolioUrl} onChange={e => setForm({ ...form, portfolioUrl: e.target.value })}/></label><button className="primary">Save profile</button></form></> : <div className="empty"><UserRound size={26}/><h2>Make this space yours.</h2><p>Sign in with Google to save your profile and keep track of your hiring activity.</p><button className="primary" onClick={login}>Continue with Google</button>{!oauthConfigured && <p className="setup-note">Google OAuth setup is pending. See the README for configuration.</p>}</div>}</section> : page === 'posted' ? <section className="workspace"><p className="eyebrow">HIRER workspace</p><h1>Post a job<span className="serif">.</span></h1>{account ? <><form onSubmit={saveJob} className="profile-form"><h2>{editingJob ? 'Edit job' : 'Create a job'}</h2><label>Job title<input required maxLength="120" value={jobForm.title} onChange={e => setJobForm({ ...jobForm, title: e.target.value })}/></label><label>Description<textarea required maxLength="10000" value={jobForm.description} onChange={e => setJobForm({ ...jobForm, description: e.target.value })}/></label><label>Location<input required value={jobForm.location} onChange={e => setJobForm({ ...jobForm, location: e.target.value })}/></label><label>Workplace<select value={jobForm.workplace} onChange={e => setJobForm({ ...jobForm, workplace: e.target.value })}><option value="REMOTE">Remote</option><option value="HYBRID">Hybrid</option><option value="ONSITE">On site</option></select></label><label>Employment type<select value={jobForm.employmentType} onChange={e => setJobForm({ ...jobForm, employmentType: e.target.value })}><option value="FULL_TIME">Full time</option><option value="PART_TIME">Part time</option><option value="CONTRACT">Contract</option><option value="INTERNSHIP">Internship</option></select></label><label>Skills<input value={jobForm.skills} onChange={e => setJobForm({ ...jobForm, skills: e.target.value })} placeholder="React, MongoDB"/></label><label>Minimum salary<input type="number" min="0" value={jobForm.salaryMin} onChange={e => setJobForm({ ...jobForm, salaryMin: e.target.value })}/></label><label>Maximum salary<input type="number" min="0" value={jobForm.salaryMax} onChange={e => setJobForm({ ...jobForm, salaryMax: e.target.value })}/></label><label>Experience (years)<input type="number" min="0" value={jobForm.experienceYears} onChange={e => setJobForm({ ...jobForm, experienceYears: e.target.value })}/></label><label>Save as<select value={jobForm.status} onChange={e => setJobForm({ ...jobForm, status: e.target.value })}><option value="DRAFT">Draft</option><option value="PUBLISHED">Published</option></select></label><div className="form-actions"><button className="primary">{editingJob ? 'Save changes' : 'Create job'}</button>{editingJob && <button type="button" className="secondary" onClick={() => { setEditingJob(null); setJobForm({ title: '', description: '', location: '', workplace: 'REMOTE', employmentType: 'FULL_TIME', skills: '', salaryMin: '', salaryMax: '', experienceYears: '', status: 'DRAFT' }); }}>Cancel</button>}</div></form><section className="list owned-jobs"><h2>Your job posts <span>{myJobs.length}</span></h2>{myJobs.length ? myJobs.map(job => <article className="owned-job" key={job._id}><div><strong>{job.title}</strong><p>{job.location} · {job.employmentType?.replace('_', ' ')} · {job.status}</p></div><div className="form-actions"><button className="secondary" onClick={() => showApplicants(job)}>Applicants</button><button className="secondary" onClick={() => { setEditingJob(job._id); setJobForm({ title: job.title, description: job.description, location: job.location, workplace: job.workplace, employmentType: job.employmentType, skills: (job.skills || []).join(', '), salaryMin: job.salaryMin ?? '', salaryMax: job.salaryMax ?? '', experienceYears: job.experienceYears ?? '', status: job.status }); }}>Edit</button>{job.status !== 'CLOSED' && <button className="secondary" onClick={() => updateJob(job, { status: job.status === 'PUBLISHED' ? 'PAUSED' : 'PUBLISHED' })}>{job.status === 'PUBLISHED' ? 'Pause' : 'Publish'}</button>}{job.status !== 'CLOSED' && <button className="secondary" onClick={() => updateJob(job, { status: 'CLOSED' })}>Close</button>}{job.status === 'DRAFT' && <button className="secondary" onClick={async () => { try { await call(`/api/jobs/${job._id}`, { method: 'DELETE' }); setMyJobs((await call('/api/jobs/mine')).data); } catch (error) { setNotice(error.message); } }}>Delete draft</button>}</div></article>) : <p>No jobs yet. Save a draft or publish your first role.</p>}</section></> : <div className="empty"><h2>Your hiring workspace.</h2><p>Sign in to create and manage your job posts.</p><button className="primary" onClick={login}>Continue with Google</button></div>}</section> : page === 'detail' && selectedJob ? <section className="workspace"><button className="secondary" onClick={() => setPage('home')}>← Back to jobs</button><p className="eyebrow">{selectedJob.workplace} · {selectedJob.employmentType?.replace('_',' ')}</p><h1>{selectedJob.title}<span className="serif">.</span></h1><p className="company">{selectedJob.location} · Posted by {selectedJob.hirerId?.displayName || 'DEV-HIRE hirer'}</p><div className="job-detail"><p>{selectedJob.description}</p><p>Experience: {selectedJob.experienceYears ?? 'Not specified'} years · Salary: {selectedJob.salaryMin ?? '—'}–{selectedJob.salaryMax ?? '—'} {selectedJob.currency || ''}</p><div className="tags">{(selectedJob.skills || []).map(skill => <span key={skill}>{skill}</span>)}</div></div><form onSubmit={apply} className="profile-form application-form"><h2>Apply for this role</h2>{account ? <><label>Resume URL<input required type="url" value={applicationForm.resumeUrl} onChange={e => setApplicationForm({...applicationForm,resumeUrl:e.target.value})} placeholder="https://…"/></label><label>Cover note<textarea maxLength="4000" value={applicationForm.coverNote} onChange={e => setApplicationForm({...applicationForm,coverNote:e.target.value})}/></label><button className="primary">Submit application</button></> : <><p>Sign in with Google to apply and track your application.</p><button type="button" className="primary" onClick={login}>Continue with Google</button></>}</form></section>  : <section className="workspace"><p className="eyebrow">DEV-HIRE workspace</p><h1>Applied jobs<span className="serif">.</span></h1><div className="search applied-search"><Search size={19}/><input value={q} onChange={event => { setQ(event.target.value); setApplicationPage(1); }} placeholder="Search jobs by title or location"/></div><label className="status-filter">Application status<select value={applicationStatus} onChange={e => { setApplicationStatus(e.target.value); setApplicationPage(1); }}><option value="">All statuses</option><option value="SUBMITTED">Submitted</option><option value="REVIEWING">Reviewing</option><option value="SHORTLISTED">Shortlisted</option><option value="REJECTED">Rejected</option><option value="HIRED">Hired</option><option value="WITHDRAWN">Withdrawn</option></select></label>{account ? <>{applications.length ? applications.map(item => <article className="owned-job" key={item._id}><div><strong>{item.jobId?.title || 'Job unavailable'}</strong><p>{item.jobId?.location} · Applied {new Date(item.appliedAt).toLocaleDateString()} · {item.status}</p></div>{['SUBMITTED','REVIEWING'].includes(item.status) && <button className="secondary" onClick={async () => { try { await call(`/api/applications/${item._id}/status`,{method:'PATCH',body:JSON.stringify({status:'WITHDRAWN'})}); setApplications(current => current.map(application => application._id === item._id ? {...application,status:'WITHDRAWN'} : application)); } catch (error) { setNotice(error.message); } }}>Withdraw</button>}</article>) : <p className="empty">{applicationCount ? 'No applications match these filters.' : 'You have not applied to any jobs yet.'}</p>}{applicationPages > 1 && <div className="pagination"><button className="secondary" disabled={applicationPage <= 1} onClick={() => setApplicationPage(applicationPage - 1)}>Previous</button><span>Page {applicationPage} of {applicationPages} · {applicationCount} applications</span><button className="secondary" disabled={applicationPage >= applicationPages} onClick={() => setApplicationPage(applicationPage + 1)}>Next</button></div>}</> : <div className="empty"><BriefcaseBusiness size={26}/><h2>Track your applications.</h2><p>Sign in to view your application status.</p><button className="primary" onClick={login}>Continue with Google</button></div>}</section>}{applicantJob && <div className="applicant-panel"><div className="applicant-head"><h2>Applicants · {applicantJob.title}</h2><button className="secondary" onClick={() => setApplicantJob(null)}>Close</button></div>{applications.length ? applications.map(item => <article className="owned-job" key={item._id}><div><strong>{item.applicantId?.displayName}</strong><p>{item.applicantId?.email} · {item.status} · <a href={item.resumeUrl} target="_blank" rel="noreferrer">Resume</a>{item.coverNote && <><br/>{item.coverNote}</>}</p></div><select aria-label="Application status" value={item.status} onChange={async e => { try { await call(`/api/applications/${item._id}/status`,{method:"PATCH",body:JSON.stringify({status:e.target.value})}); setApplications((await call(`/api/jobs/${applicantJob._id}/applications`)).data); } catch(error) { setNotice(error.message); } }}><option value="SUBMITTED">Submitted</option><option value="REVIEWING">Reviewing</option><option value="SHORTLISTED">Shortlisted</option><option value="REJECTED">Rejected</option><option value="HIRED">Hired</option></select></article>) : <p>No applications yet.</p>}</div>}</main>
    <footer><span>DEV-HIRE © 2026</span><span>Made for people who care about their work.</span></footer>
  </div>;
}
createRoot(document.getElementById('root')).render(<App/>);

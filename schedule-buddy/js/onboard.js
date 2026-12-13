// 처음 시작 도우미: 아이마다 첫 설정을 순서대로 안내해요 (부모 오늘 탭)
import { state, rerender, kidDoc, childName, saveKidFields } from './store.js';
import { pushStatus } from './push.js';
import { esc, toast } from './util.js';

export function onboardCard() {
  const k = kidDoc();
  if (!state.kid || k.onboarded) return '';
  const steps = [
    { done: !!k.grade, t: `${esc(childName())} 학년 고르기`, d: '목표가 빠듯한지, 하루 공부량이 많은지 알려줄 때 써요', act: 'obGrade', btn: '학년 고르기' },
    { done: state.schedules.length > 0, t: '시간표 넣기', d: '학교·학원 시간표 사진을 찍으면 한 번에 들어가요', act: 'tiOpen', btn: '📷 시간표 사진' },
    { done: state.books.length > 0, t: '첫 교재 등록', d: '차례 사진 + 말 한마디로 하루 분량이 짜여요', act: 'obBook', btn: '교재 등록' },
    { done: state.members.some((m) => m.role === 'child' && m.kidId === state.kid), t: `${esc(childName())} 폰 연결`, d: '아이의 폰에서 알림을 받고 완료를 눌러요', act: 'obPhone', btn: '연결 코드' },
    { done: pushStatus() === 'on', t: '내 폰 알림 켜기', d: '완료·도착·픽업 알림을 받아요', act: 'obPush', btn: '알림 켜기' }
  ];
  const left = steps.filter((s) => !s.done).length;
  return `<div class="card ob-card">
    <div class="row between"><h2>🚀 처음 시작 도우미</h2><span class="chip">${steps.length - left} / ${steps.length}</span></div>
    ${steps.map((s, i) => `<div class="ob-step ${s.done ? 'done' : ''}">
      <span class="ob-n">${s.done ? '✓' : i + 1}</span>
      <div class="grow"><p class="big">${s.t}</p><p class="lbl">${s.d}</p></div>
      ${s.done ? '' : `<button class="btn soft small" data-act="${s.act}">${s.btn}</button>`}</div>`).join('')}
    <button class="link-btn" data-act="obDone">${left ? '나중에 할게요 (도우미 닫기)' : '다 했어요! 도우미 닫기'}</button>
  </div>`;
}

export function onboardHandlers() {
  const ui = state.ui;
  return {
    obGrade: () => { ui.tab = 'more'; rerender(); setTimeout(() => document.getElementById('kid-grade')?.focus(), 100); },
    obBook: () => { ui.tab = 'prog'; ui.bookForm = { name: '', total: '', done: 0, due: '' }; rerender(); },
    obPhone: () => { ui.tab = 'more'; rerender(); toast('아래 "폰 연결 코드 만들기"를 눌러 주세요'); },
    obPush: () => { ui.tab = 'more'; rerender(); window.scrollTo(0, 0); },
    obDone: async () => { try { await saveKidFields(state.kid, { onboarded: true }); } catch (e) { toast('저장하지 못했어요'); } }
  };
}

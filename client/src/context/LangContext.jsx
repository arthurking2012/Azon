import React, { createContext, useContext, useState } from 'react';

const LANG_KEY = 'azons_lang';

const STRINGS = {
  en: {
    appSubtitle: 'Private Dungeon Tower & Multiplayer Quiz Platform',
    privateRealm: 'PRIVATE REALM',
    langLabel: 'Language',
    login: 'Login',
    createAccount: 'Create Account',
    nickname: 'Nickname',
    password: 'Password',
    enterCitadel: 'Enter Citadel (Login)',
    forgeAccount: 'Forge Account',
    entering: 'Entering Realm...',
    choosePortrait: 'Choose Portrait',
    hidePortraits: 'Hide Portraits',
    havePin: 'Have a live Game PIN from a friend?',
    joinId: 'JOIN ID',
    mainSanctum: 'Main Sanctum',
    playJoin: 'PLAY / JOIN ID',
    myDungeons: 'MY DUNGEONS',
    createDungeon: 'CREATE DUNGEON',
    myQuizzes: 'MY QUIZZES',
    sharedProjects: 'SHARED PROJECTS',
    profile: 'PROFILE',
    settings: 'SETTINGS',
    signOut: 'Sign Out',
    welcome: 'Welcome',
    heroDesc: 'Build private dungeon towers, forge quizzes with friends, and conquer floors together.',
    commandHall: 'Citadel Command Hall',
    totalPoints: 'Total Points',
    floorsCleared: 'Floors Cleared',
    matchesPlayed: 'Matches Played',
    victories: 'Victories',
    joinDesc: 'Enter a 6-digit Game PIN, pick your anime hero, and battle in real time.',
    dungeonsDesc: 'Explore your personal dungeon towers, track floor progress, and launch lobbies.',
    createDungeonDesc: 'Forge a new multi-floor tower map with glowing circular nodes and quiz trials.',
    quizzesDesc: 'Design classic Kahoot-style quizzes with multiple choice, true/false, images & more.',
    sharedDesc: 'Collaborate in real time with invited allies on shared dungeons and quizzes.',
    profileDesc: 'Inspect your anime portrait, statistics, completed floors, and match history.',
    settingsDesc: 'Customize your anime avatar, language, audio/animation preferences, and security.',
    joinPinTitle: 'JOIN BY GAME PIN',
    joinPinDesc: 'Enter the 6-digit Game PIN provided by your dungeon host.',
    enterPortal: 'Enter Portal',
    chooseChampion: 'Choose Your Anime Champion',
    readyBtn: 'READY',
    createNewQuiz: 'Create New Quiz',
    createNewDungeon: 'Create Dungeon',
    searchQuizzes: 'Search your private quizzes...',
    searchDungeons: 'Search your dungeon towers...',
    save: 'Save',
    share: 'SHARE',
    hostLobby: 'Host Lobby',
    back: 'Back',
    cancel: 'Cancel',
    delete: 'Delete',
    saveBackup: 'Save Backup (.json)',
    loadBackup: 'Restore From File',
    backupSaved: 'Backup file downloaded!',
    backupLoaded: 'Realm restored from backup file!',
    backupTitle: 'Save & Restore AZONS Realm',
    backupSaveHint: 'Save your account, anime character, points, dungeons, and quizzes so you can restore them anytime on PC or phone.',
    backupRestoreHint: 'Select your saved .json file (including older AZONS saves) or paste the backup text below.',
    downloadFileBtn: 'Download Backup File (.json)',
    shareToPhone: 'Share / Save to Phone',
    copyBackupText: 'Copy Backup Text',
    backupCopied: 'Backup text copied!',
    chooseBackupFile: 'Choose Saved File (.json)',
    orPasteBackup: 'Or Paste Backup Text (Mobile Fallback)',
    restorePastedBtn: 'Restore Pasted Backup',
    backupPasswordPlaceholder: 'Enter account password to confirm',
  },
  ka: {
    appSubtitle: 'პრივატული დუნჯონ-კოშკების და მულტიპლეერ ქვიზების პლატფორმა',
    privateRealm: 'პრივატული სამეფო',
    langLabel: 'ენა',
    login: 'შესვლა',
    createAccount: 'ანგარიშის შექმნა',
    nickname: 'მეტსახელი (Nickname)',
    password: 'პაროლი',
    enterCitadel: 'ციტადელში შესვლა',
    forgeAccount: 'ანგარიშის შექმნა',
    entering: 'შესვლა...',
    choosePortrait: 'აირჩიე ავატარი',
    hidePortraits: 'ავატარების დამალვა',
    havePin: 'გაქვს თამაშის PIN კოდი მეგობრისგან?',
    joinId: 'PIN-ით შესვლა',
    mainSanctum: 'მთავარი მენიუ',
    playJoin: 'თამაში / JOIN ID',
    myDungeons: 'ჩემი დუნჯონები',
    createDungeon: 'შექმენი დუნჯონი',
    myQuizzes: 'ჩემი ქვიზები',
    sharedProjects: 'გაზიარებული პროექტები',
    profile: 'პროფილი',
    settings: 'პარამეტრები',
    signOut: 'გასვლა',
    welcome: 'მოგესალმები',
    heroDesc: 'შექმენი პრივატული დუნჯონ-კოშკები, შეადგინე ქვიზები მეგობრებთან ერთად და დაიპყარი სართულები.',
    commandHall: 'ციტადელის მთავარი დარბაზი',
    totalPoints: 'საერთო ქულა',
    floorsCleared: 'გავლილი სართული',
    matchesPlayed: 'ნათამაშები მატჩი',
    victories: 'გამარჯვება',
    joinDesc: 'შეიყვანე 6-ნიშნა PIN კოდი, აირჩიე ანიმე გმირი და ითამაშე რეალურ დროში.',
    dungeonsDesc: 'მართე შენი დუნჯონ-კოშკები, ნახე სართულების პროგრესი და გახსენი ლობი.',
    createDungeonDesc: 'შექმენი მრავალსართულიანი კოშკის რუკა მანათობელი წრეებით და ქვიზებით.',
    quizzesDesc: 'შექმენი კლასიკური Kahoot-სტილის ქვიზები სურათებით, ტაიმერით და ქულებით.',
    sharedDesc: 'იმუშავე რეალურ დროში მეგობრებთან ერთად გაზიარებულ დუნჯონებსა და ქვიზებზე.',
    profileDesc: 'ნახე შენი ანიმე პორტრეტი, სტატისტიკა, გავლილი სართულები და თამაშების ისტორია.',
    settingsDesc: 'შეცვალე ანიმე ავატარი, ენა, ხმის/ანიმაციის პარამეტრები და პაროლი.',
    joinPinTitle: 'თამაშში შესვლა PIN-ით',
    joinPinDesc: 'შეიყვანე 6-ნიშნა Game PIN კოდი, რომელიც ჰოსტმა მოგცა.',
    enterPortal: 'პორტალში შესვლა',
    chooseChampion: 'აირჩიე ანიმე პერსონაჟი',
    readyBtn: 'მზად ვარ',
    createNewQuiz: 'ახალი ქვიზის შექმნა',
    createNewDungeon: 'დუნჯონის შექმნა',
    searchQuizzes: 'მოძებნე შენი ქვიზები...',
    searchDungeons: 'მოძებნე შენი დუნჯონები...',
    save: 'შენახვა',
    share: 'გაზიარება',
    hostLobby: 'ლობის გახსნა',
    back: 'უკან',
    cancel: 'გაუქმება',
    delete: 'წაშლა',
    saveBackup: 'შენახვა ფაილად (.json)',
    loadBackup: 'ფაილიდან აღდგენა',
    backupSaved: 'სარეზერვო ფაილი ჩამოიტვირთა!',
    backupLoaded: 'ანგარიში, დუნჯონები და ქვიზები აღდგა!',
    backupTitle: 'შენახვა და აღდგენა (PC / ტელეფონი)',
    backupSaveHint: 'შეინახე შენი ანგარიში, პერსონაჟი, ქულები, დუნჯონები და ქვიზები, რომ ნებისმიერ დროს აღადგინო კომპიუტერზეც და ტელეფონზეც.',
    backupRestoreHint: 'აირჩიე შენახული .json ფაილი (ძველი სეივიც მუშაობს!) ან ჩასვი დაკოპირებული ტექსტი ქვემოთ.',
    downloadFileBtn: 'ფაილის ჩამოწერა (.json)',
    shareToPhone: 'გაზიარება / ტელეფონში შენახვა',
    copyBackupText: 'სეივის ტექსტად დაკოპირება',
    backupCopied: 'სეივის ტექსტი დაკოპირდა!',
    chooseBackupFile: 'აირჩიე შენახული ფაილი',
    orPasteBackup: 'ან ჩასვი დაკოპირებული სეივი (ტელეფონისთვის)',
    restorePastedBtn: 'ტექსტიდან აღდგენა',
    backupPasswordPlaceholder: 'შეიყვანე ანგარიშის პაროლი დასადასტურებლად',
  },
};

const LangContext = createContext(null);

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem(LANG_KEY) || 'en');

  const setLang = (next) => {
    const valid = next === 'ka' ? 'ka' : 'en';
    localStorage.setItem(LANG_KEY, valid);
    setLangState(valid);
  };

  const t = (key) => STRINGS[lang]?.[key] || STRINGS.en[key] || key;

  return <LangContext.Provider value={{ lang, setLang, t }}>{children}</LangContext.Provider>;
}

export function useLang() {
  return useContext(LangContext);
}

export function LanguageSwitch({ compact = false }) {
  const { lang, setLang } = useLang();
  return (
    <div
      style={{
        display: 'inline-flex',
        background: 'rgba(8, 10, 18, 0.85)',
        border: '1px solid rgba(245, 185, 66, 0.35)',
        borderRadius: 10,
        padding: 3,
        gap: 3,
      }}
    >
      <button
        type="button"
        onClick={() => setLang('en')}
        className={`btn btn-sm ${lang === 'en' ? 'btn-primary' : 'btn-secondary'}`}
        style={{ border: 'none', padding: compact ? '4px 9px' : '6px 12px' }}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('ka')}
        className={`btn btn-sm ${lang === 'ka' ? 'btn-primary' : 'btn-secondary'}`}
        style={{ border: 'none', padding: compact ? '4px 9px' : '6px 12px' }}
      >
        ქარ
      </button>
    </div>
  );
}

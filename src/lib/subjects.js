// National Curriculum subjects, used until an admin customises the list.
const s = (slug, name, color, classLevels) => ({ slug, name, color, classLevels });
const junior = [6, 7, 8];
const senior = [9, 10];
const all = [...junior, ...senior];

export const DEFAULT_SUBJECTS = [
  s("bangla", "বাংলা", "red", all),
  s("english", "ইংরেজি", "blue", all),
  s("math", "গণিত", "green", all),
  s("science", "বিজ্ঞান", "teal", all),
  s("bgs", "বাংলাদেশ ও বিশ্বপরিচয়", "ochre", all),
  s("ict", "তথ্য ও যোগাযোগ প্রযুক্তি", "slate", all),
  s("religion", "ধর্ম ও নৈতিক শিক্ষা", "plum", all),
  s("agriculture", "কৃষিশিক্ষা", "green", all),
  s("physics", "পদার্থবিজ্ঞান", "blue", senior),
  s("chemistry", "রসায়ন", "teal", senior),
  s("biology", "জীববিজ্ঞান", "green", senior),
  s("higher-math", "উচ্চতর গণিত", "slate", senior),
  s("accounting", "হিসাববিজ্ঞান", "ochre", senior),
  s("finance", "ফিন্যান্স ও ব্যাংকিং", "plum", senior),
  s("business", "ব্যবসায় উদ্যোগ", "red", senior),
  s("geography", "ভূগোল ও পরিবেশ", "teal", senior),
  s("civics", "পৌরনীতি ও নাগরিকতা", "blue", senior),
  s("history", "ইতিহাস", "ochre", senior),
].map((subject, order) => ({ ...subject, order }));

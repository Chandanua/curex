// In-app user guide. Patient guide is available in English, Kannada and Hindi; staff guides in English.
// (Kannada and Hindi are prototype translations and should be reviewed by a native speaker.)
const s = (tone, title, body, action, actionLabel) => ({ tone, title, body, action, actionLabel });

export const GUIDE = {
  patient: {
    intro: {
      en: 'Five simple steps, about one minute to read.',
      kn: 'ಐದು ಸರಳ ಹಂತಗಳು, ಓದಲು ಸುಮಾರು ಒಂದು ನಿಮಿಷ.',
      hi: 'पाँच आसान कदम, पढ़ने में लगभग एक मिनट।',
    },
    steps: [
      s('violet',
        { en: 'Check a medicine', kn: 'ಔಷಧವನ್ನು ಪರಿಶೀಲಿಸಿ', hi: 'दवा जाँचें' },
        { en: 'In box 1, drop a clear photo of the medicine strip or box, or type its name. No photo handy? Tap one of the sample packs.', kn: 'ಬಾಕ್ಸ್ 1 ರಲ್ಲಿ ಔಷಧದ ಪಟ್ಟಿ ಅಥವಾ ಡಬ್ಬದ ಸ್ಪಷ್ಟ ಫೋಟೋ ಹಾಕಿ ಅಥವಾ ಹೆಸರನ್ನು ಟೈಪ್ ಮಾಡಿ. ಫೋಟೋ ಇಲ್ಲದಿದ್ದರೆ ಮಾದರಿ ಪ್ಯಾಕ್ ಒತ್ತಿ.', hi: 'बॉक्स 1 में दवा के पत्ते या डिब्बे की साफ़ फ़ोटो डालें या नाम लिखें। फ़ोटो नहीं है? कोई नमूना पैक दबाएँ।' },
        'sample', { en: 'Try a sample pack', kn: 'ಮಾದರಿ ಪ್ಯಾಕ್ ಪ್ರಯತ್ನಿಸಿ', hi: 'नमूना पैक आज़माएँ' }),
      s('emerald',
        { en: 'Read the report', kn: 'ವರದಿಯನ್ನು ಓದಿ', hi: 'रिपोर्ट पढ़ें' },
        { en: 'A side panel opens with numbered sections: 1 What it is, 2 How trustworthy it is, 3 How to save money, 4 Explained simply, 5 What to do next. Just read them top to bottom.', kn: 'ಬದಿಯಲ್ಲಿ ಸಂಖ್ಯೆಯ ವಿಭಾಗಗಳು ತೆರೆಯುತ್ತವೆ: 1 ಇದು ಏನು, 2 ಎಷ್ಟು ನಂಬಿಕೆಯಾಗಿದೆ, 3 ಹಣ ಉಳಿತಾಯ, 4 ಸರಳ ವಿವರಣೆ, 5 ಮುಂದೇನು. ಮೇಲಿನಿಂದ ಕೆಳಗೆ ಓದಿ.', hi: 'किनारे पर क्रमांकित भाग खुलते हैं: 1 यह क्या है, 2 कितनी भरोसेमंद, 3 पैसे कैसे बचें, 4 आसान भाषा में, 5 आगे क्या करें। ऊपर से नीचे पढ़ें।' }),
      s('teal',
        { en: 'See cheaper options', kn: 'ಕಡಿಮೆ ಬೆಲೆಯ ಆಯ್ಕೆಗಳು', hi: 'सस्ते विकल्प देखें' },
        { en: 'Section 3 shows equivalent generic medicines and how much you could save. Never switch on your own: a red strip reminds you that a doctor must review it first.', kn: 'ವಿಭಾಗ 3 ರಲ್ಲಿ ಸಮಾನ ಜೆನೆರಿಕ್ ಔಷಧಗಳು ಮತ್ತು ಉಳಿತಾಯ ತೋರಿಸುತ್ತದೆ. ನೀವೇ ಬದಲಾಯಿಸಬೇಡಿ: ಮೊದಲು ವೈದ್ಯರು ಪರಿಶೀಲಿಸಬೇಕು ಎಂದು ಕೆಂಪು ಪಟ್ಟಿ ನೆನಪಿಸುತ್ತದೆ.', hi: 'भाग 3 में समान जेनेरिक दवाएँ और बचत दिखती है। खुद बदलाव न करें: लाल पट्टी याद दिलाती है कि पहले डॉक्टर की समीक्षा ज़रूरी है।' }),
      s('sky',
        { en: 'Ask a doctor', kn: 'ವೈದ್ಯರನ್ನು ಕೇಳಿ', hi: 'डॉक्टर से पूछें' },
        { en: 'In section 5 press “Ask a doctor to review”. A doctor sees your report live, checks the evidence and replies. They can also set up your dose reminders for you.', kn: 'ವಿಭಾಗ 5 ರಲ್ಲಿ “ವೈದ್ಯರನ್ನು ಕೇಳಿ” ಒತ್ತಿ. ವೈದ್ಯರು ನಿಮ್ಮ ವರದಿಯನ್ನು ತಕ್ಷಣ ನೋಡಿ ಪುರಾವೆ ಪರಿಶೀಲಿಸಿ ಉತ್ತರಿಸುತ್ತಾರೆ. ನಿಮ್ಮ ಡೋಸ್ ನೆನಪೋಲೆಗಳನ್ನೂ ಹೊಂದಿಸಬಹುದು.', hi: 'भाग 5 में “डॉक्टर से पूछें” दबाएँ। डॉक्टर आपकी रिपोर्ट तुरंत देखकर प्रमाण जाँचते और जवाब देते हैं। वे आपके खुराक रिमाइंडर भी लगा सकते हैं।' }),
      s('orange',
        { en: 'Never miss a dose', kn: 'ಡೋಸ್ ತಪ್ಪಿಸಬೇಡಿ', hi: 'खुराक न चूकें' },
        { en: 'Box 2 lists today’s doses. When it is time, a pop-up rings with a sound: press Taken, or Snooze to be reminded again soon. When tablets run low, a refill is requested for you.', kn: 'ಬಾಕ್ಸ್ 2 ರಲ್ಲಿ ಇಂದಿನ ಡೋಸ್‌ಗಳಿವೆ. ಸಮಯವಾದಾಗ ಶಬ್ದದೊಂದಿಗೆ ಪಾಪ್-ಅಪ್ ಬರುತ್ತದೆ: “ತೆಗೆದುಕೊಂಡೆ” ಅಥವಾ ಮತ್ತೆ ನೆನಪಿಸಲು “ಮುಂದೂಡಿ” ಒತ್ತಿ. ಮಾತ್ರೆಗಳು ಕಡಿಮೆಯಾದರೆ ಮರುಪೂರಣ ತಾನಾಗಿ ಕೇಳಲಾಗುತ್ತದೆ.', hi: 'बॉक्स 2 में आज की खुराकें हैं। समय होने पर आवाज़ के साथ पॉप-अप आता है: “ले ली” दबाएँ या दोबारा याद दिलाने के लिए “बाद में” दबाएँ। गोलियाँ कम होने पर रिफ़िल अपने-आप माँगा जाता है।' },
        'testReminder', { en: 'Ring a test reminder', kn: 'ಪರೀಕ್ಷಾ ನೆನಪೋಲೆ', hi: 'टेस्ट रिमाइंडर बजाएँ' }),
    ],
    tips: [
      { en: 'Use the language buttons at the top (EN / ಕನ್ನಡ / हिन्दी) any time. Press Listen in section 4 to hear the explanation.', kn: 'ಮೇಲಿನ ಭಾಷಾ ಬಟನ್‌ಗಳನ್ನು ಯಾವಾಗ ಬೇಕಾದರೂ ಬಳಸಿ. ವಿಭಾಗ 4 ರಲ್ಲಿ “ಕೇಳಿ” ಒತ್ತಿದರೆ ವಿವರಣೆ ಕೇಳಿಸುತ್ತದೆ.', hi: 'ऊपर भाषा बटन (EN / ಕನ್ನಡ / हिन्दी) कभी भी बदलें। भाग 4 में “सुनें” दबाकर समझाइश सुनें।' },
      { en: 'Photos work best when the text is flat, bright and fills the picture. Blurry photos can be misread, so check the name shown matches your pack.', kn: 'ಅಕ್ಷರಗಳು ಸ್ಪಷ್ಟವಾಗಿ, ಬೆಳಕಿನಲ್ಲಿ ಇದ್ದರೆ ಫೋಟೋ ಚೆನ್ನಾಗಿ ಓದಲಾಗುತ್ತದೆ. ಮಸುಕಾದ ಫೋಟೋ ತಪ್ಪಾಗಿ ಓದಬಹುದು; ತೋರಿಸಿದ ಹೆಸರು ನಿಮ್ಮ ಪ್ಯಾಕ್‌ಗೆ ಹೊಂದುತ್ತದೆಯೇ ನೋಡಿ.', hi: 'जब अक्षर सीधे, रोशनी में और तस्वीर में भरे हों तब फ़ोटो सबसे अच्छी पढ़ी जाती है। धुंधली फ़ोटो गलत पढ़ी जा सकती है, इसलिए दिखा नाम अपने पैक से मिलाएँ।' },
      { en: 'Wrong match? Use “Not this? Choose another match” at the top of the report.', kn: 'ತಪ್ಪಾದ ಹೊಂದಾಣಿಕೆಯೇ? ವರದಿಯ ಮೇಲ್ಭಾಗದಲ್ಲಿ “ಇದಲ್ಲವೇ? ಬೇರೆ ಆರಿಸಿ” ಬಳಸಿ.', hi: 'गलत मिलान? रिपोर्ट के ऊपर “यह नहीं? दूसरा चुनें” दबाएँ।' },
    ],
  },
  doctor: {
    intro: { en: 'Review a request in about two minutes. Credits are the same whatever you decide.' },
    steps: [
      s('sky', { en: 'Open a request', kn: '', hi: '' }, { en: 'Box 1 lists patient requests that are waiting. Press one to open the review workspace on the right.' }),
      s('violet', { en: 'Check the pack and evidence', kn: '', hi: '' }, { en: 'You see the patient’s photo, the pack checks (expiry, batch, licence, price), the side-by-side comparison and the evidence labels. Anything marked Unverified or Unavailable is a gap, not a pass.' }),
      s('emerald', { en: 'Decide and write a note', kn: '', hi: '' }, { en: 'Choose Approve, Not recommended or Need more information. A short note is required unless you approve. Tick “I checked the evidence” when you did.' }),
      s('orange', { en: 'Set the dose plan', kn: '', hi: '' }, { en: 'When approving, add the dose times, tablets per dose and food advice. The patient’s reminders start straight away and you can follow their adherence.' }),
      s('amber', { en: 'Earn credits', kn: '', hi: '' }, { en: 'Box 2 shows your credits, tier and rewards. You earn for completing a review, checking evidence, writing a note, replying quickly and guiding the patient to a pharmacy, never for a particular outcome.' }),
    ],
    tips: [{ en: 'Press the bell for alerts. A new request pops up live; you do not need to refresh.' }, { en: 'The red strip is deliberate: TRUSTMED never approves a substitution, only you do.' }],
  },
  pharmacy: {
    intro: { en: 'Keep refills moving and your prices honest.' },
    steps: [
      s('teal', { en: 'Watch the refill board', kn: '', hi: '' }, { en: 'Box 1 has four columns. New refills appear in Requested, some automatically when a patient’s tablets run low.' }),
      s('violet', { en: 'Move each card along', kn: '', hi: '' }, { en: 'Press the button on a card: Accept, then Ready for pickup, then Dispensed. The patient sees every step and their tablet count goes up when you press Dispensed.' }),
      s('amber', { en: 'Keep prices and stock current', kn: '', hi: '' }, { en: 'Box 2 lists your products. Change a price or switch In stock / Out; doctors and patients see it live. Old prices are flagged as outdated.' }),
    ],
    tips: [{ en: 'Refills sent by patients and automatic ones look the same, except for the “Automatic” tag.' }],
  },
  admin: {
    intro: { en: 'A live view of every service, and the targets from the project plan.' },
    steps: [
      s('violet', { en: 'Watch the pipeline', kn: '', hi: '' }, { en: 'Box 1 shows the four layers (Input, Data and Evidence, AI and Comparison, Output and Review). A service lights up each time it handles something.' }),
      s('emerald', { en: 'Check the targets', kn: '', hi: '' }, { en: 'Box 2 shows the three project targets: 30+ curated products, 3 languages and 100% source traceability.' }),
      s('orange', { en: 'Trigger things', kn: '', hi: '' }, { en: 'Box 4 lets you send an alert to everyone or ring a test dose reminder on a patient’s dashboard, to demonstrate live communication.', }, 'testDose', { en: 'Ring a test reminder' }),
      s('amber', { en: 'Review evidence', kn: '', hi: '' }, { en: 'Open the Evidence desk to mark documents Verified, Unverified or Unavailable. Every screen updates instantly.' }, 'evidence', { en: 'Open the evidence desk' }),
    ],
    tips: [{ en: 'The live feed in box 3 is the same stream that powers every dashboard.' }],
  },
};

export const LEGEND = [
  { status: 'verified', text: { en: 'We hold a document for this and a person checked it. The source is shown.', kn: 'ಈ ಬಗ್ಗೆ ದಾಖಲೆ ಇದೆ ಮತ್ತು ವ್ಯಕ್ತಿಯೊಬ್ಬರು ಪರಿಶೀಲಿಸಿದ್ದಾರೆ. ಮೂಲ ತೋರಿಸಲಾಗಿದೆ.', hi: 'इसके लिए हमारे पास दस्तावेज़ है और किसी व्यक्ति ने जाँचा है। स्रोत दिखाया गया है।' } },
  { status: 'unverified', text: { en: 'A document exists but nobody has checked it yet. Treat it with care.', kn: 'ದಾಖಲೆ ಇದೆ ಆದರೆ ಇನ್ನೂ ಯಾರೂ ಪರಿಶೀಲಿಸಿಲ್ಲ. ಎಚ್ಚರಿಕೆಯಿಂದ ನೋಡಿ.', hi: 'दस्तावेज़ है पर अभी किसी ने जाँचा नहीं। सावधानी से लें।' } },
  { status: 'unavailable', text: { en: 'We have nothing for this. We make no claim about it.', kn: 'ಇದರ ಬಗ್ಗೆ ನಮ್ಮ ಬಳಿ ಏನೂ ಇಲ್ಲ. ನಾವು ಯಾವುದೇ ಹೇಳಿಕೆ ನೀಡುವುದಿಲ್ಲ.', hi: 'इसके बारे में हमारे पास कुछ नहीं है। हम कोई दावा नहीं करते।' } },
  { status: 'flagged', text: { en: 'A problem was reported, for example a batch quality alert.', kn: 'ಸಮಸ್ಯೆ ವರದಿಯಾಗಿದೆ, ಉದಾ: ಬ್ಯಾಚ್ ಗುಣಮಟ್ಟ ಎಚ್ಚರಿಕೆ.', hi: 'कोई समस्या दर्ज है, जैसे बैच की गुणवत्ता चेतावनी।' } },
  { status: 'expired', text: { en: 'The document is out of date.', kn: 'ದಾಖಲೆಯ ಅವಧಿ ಮುಗಿದಿದೆ.', hi: 'दस्तावेज़ की मियाद खत्म हो चुकी है।' } },
];

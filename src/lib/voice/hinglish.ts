/**
 * Prepares text for the Hindi voice. It pronounces Devanagari correctly, but
 * reads Roman Hinglish with English rules ("khol" sounds like "kall").
 * Unknown Latin words stay as they are and are read as English.
 */
const WORDS =
  'aaj:आज aapka:आपका aapke:आपके aapki:आपकी aap:आप aapko:आपको aage:आगे aaya:आया abhi:अभी accha:अच्छा acha:अच्छा agar:अगर agla:अगला agle:अगले agli:अगली aur:और ab:अब ' +
  'baad:बाद baar:बार baat:बात baje:बजे baki:बाकी baaki:बाकी banana:बनाना banani:बनानी banao:बनाओ bata:बता batao:बताओ bataiye:बताइए batana:बताना badal:बदल badalni:बदलनी badha:बढ़ा bahut:बहुत band:बंद boliye:बोलिए bolo:बोलो bhi:भी bill:बिल ' +
  'chahiye:चाहिए chai:चाय chala:चला chalana:चलाना chalao:चलाओ chalu:चालू cancel:कैंसिल calendar:कैलेंडर client:क्लाइंट computer:कंप्यूटर command:कमांड chrome:क्रोम ' +
  'daal:डाल daalna:डालना de:दे dekh:देख dekho:देखो dekhiye:देखिए dila:दिला dilana:दिलाना din:दिन diya:दिया diye:दिए di:दी do:दो dobara:दोबारा dawai:दवाई dhanyavaad:धन्यवाद delete:डिलीट document:डॉक्यूमेंट date:डेट done:डन ' +
  'ek:एक email:ईमेल file:फ़ाइल files:फ़ाइलें folder:फ़ोल्डर gaya:गया gaye:गए gayi:गई gaana:गाना google:गूगल ghanta:घंटा ghante:घंटे galat:गलत ' +
  'hai:है hain:हैं haan:हाँ hoon:हूँ hun:हूँ ho:हो hoga:होगा hogaya:होगया hota:होता hoti:होती hua:हुआ hui:हुई hue:हुए hata:हटा hafte:हफ़्ते har:हर hum:हम humein:हमें ' +
  'important:इम्पॉर्टेंट is:इस iska:इसका iski:इसकी iske:इसके isliye:इसलिए jab:जब jaise:जैसे ji:जी jo:जो jarvis:जार्विस jawab:जवाब ' +
  'ka:का ke:के ki:की kab:कब kaam:काम kahan:कहाँ kal:कल kam:कम kar:कर karna:करना karni:करनी karne:करने karo:करो kare:करे karke:करके karu:करूँ karun:करूँ khatam:ख़त्म khol:खोल khula:खुला khuli:खुली khud:ख़ुद kiya:किया kiye:किए ki:की ko:को koi:कोई kuch:कुछ kya:क्या kyun:क्यों kaise:कैसे kaun:कौन kitna:कितना kitne:कितने ' +
  'laga:लगा lagao:लगाओ lekin:लेकिन liya:लिया le:ले lo:लो main:मैं maine:मैंने mein:में me:में mera:मेरा mere:मेरे meri:मेरी mahine:महीने mausam:मौसम mil:मिल mila:मिला minute:मिनट miss:मिस mummy:मम्मी papa:पापा music:म्यूज़िक meeting:मीटिंग mute:म्यूट ' +
  'na:ना nahi:नहीं nahin:नहीं namaste:नमस्ते naya:नया nayi:नई naam:नाम news:न्यूज़ next:नेक्स्ट notepad:नोटपैड ne:ने online:ऑनलाइन open:ओपन ok:ओके okay:ओके ' +
  'padh:पढ़ par:पर pe:पे pehle:पहले pehla:पहला phir:फिर poora:पूरा poori:पूरी page:पेज play:प्ले pictures:पिक्चर्स pause:पॉज़ report:रिपोर्ट ' +
  'raha:रहा rahe:रहे rahi:रही rahunga:रहूँगा reminder:रिमाइंडर recycle:रीसायकल bin:बिन results:रिज़ल्ट्स ruko:रुको roz:रोज़ ' +
  'sab:सब saal:साल saath:साथ sakta:सकता sakte:सकते sakti:सकती sahi:सही se:से set:सेट save:सेव search:सर्च sir:सर shaam:शाम subah:सुबह raat:रात dopahar:दोपहर sirf:सिर्फ़ schedule:शेड्यूल scheduled:शेड्यूल्ड screenshot:स्क्रीनशॉट settings:सेटिंग्स system:सिस्टम shukriya:शुक्रिया ' +
  'tak:तक tab:तब tha:था the:थे thi:थी theek:ठीक thik:ठीक thoda:थोड़ा time:टाइम to:तो toh:तो task:टास्क track:ट्रैक taiyaar:तैयार tareekh:तारीख volume:वॉल्यूम video:वीडियो ' +
  'wo:वो woh:वो wala:वाला wale:वाले wali:वाली website:वेबसाइट whatsapp:व्हाट्सऐप yaad:याद ya:या yahan:यहाँ ye:ये yeh:ये youtube:यूट्यूब alarm:अलार्म birthday:बर्थडे anniversary:एनिवर्सरी folder:फ़ोल्डर ' +
  'monday:सोमवार tuesday:मंगलवार wednesday:बुधवार thursday:गुरुवार friday:शुक्रवार saturday:शनिवार sunday:रविवार mon:सोमवार tue:मंगलवार wed:बुधवार thu:गुरुवार fri:शुक्रवार sat:शनिवार sun:रविवार ' +
  'january:जनवरी february:फ़रवरी march:मार्च april:अप्रैल may:मई june:जून july:जुलाई august:अगस्त september:सितंबर october:अक्टूबर november:नवंबर december:दिसंबर jan:जनवरी feb:फ़रवरी mar:मार्च apr:अप्रैल jun:जून jul:जुलाई aug:अगस्त sep:सितंबर sept:सितंबर oct:अक्टूबर nov:नवंबर dec:दिसंबर';
const HINDI = new Map(WORDS.split(' ').map((pair) => pair.split(':') as [string, string]));

// These are also everyday English words, so they are Hindi only next to other Hindi words
const AMBIGUOUS = new Set(['is', 'the', 'to', 'do', 'me', 'main', 'may', 'par', 'band', 'bin', 'sun', 'sat', 'mar', 'wed', 'set', 'ok', 'okay', 'open', 'play', 'page', 'time', 'date', 'next', 'done', 'save', 'news', 'mil', 'jab', 'hum', 'tab', 'agar', 'de', 'le', 'lo', 'pe', 'ne', 'na', 'se', 'ho', 'hue', 'har', 'kam', 'ek', 'ab']);

/** "5:00 pm" → "शाम 5 बजे", "10:26 am" → "सुबह 10 बजकर 26 मिनट" */
function timeInWords(hourText: string, minuteText: string, half?: string): string {
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const hour24 = half ? (hour % 12) + (/p/i.test(half) ? 12 : 0) : hour;
  const part = hour24 < 4 ? 'रात' : hour24 < 12 ? 'सुबह' : hour24 < 16 ? 'दोपहर' : hour24 < 20 ? 'शाम' : 'रात';
  const spoken = hour24 % 12 || 12;
  return `${part} ${spoken} ${minute ? `बजकर ${minute} मिनट` : 'बजे'}`;
}

export function toSpeakable(text: string): string {
  const prepared = text
    .replace(/\b(\d{1,2}):(\d{2})\s*([ap])\.?m\b\.?/gi, (_, h: string, m: string, half: string) => timeInWords(h, m, half))
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b(?!:)/g, (_, h: string, m: string) => timeInWords(h, m))
    .replace(/°\s*C\b/g, ' डिग्री')
    .replace(/(\d)\s*%/g, '$1 प्रतिशत')
    .replace(/₹\s*([\d,.]+)/g, '$1 रुपये')
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/&/g, ' और ');

  const latin = prepared.match(/[A-Za-z]+/g) ?? [];
  const sure = latin.filter((word) => HINDI.has(word.toLowerCase()) && !AMBIGUOUS.has(word.toLowerCase())).length;
  const isHindi = /[\u0900-\u097F]/.test(prepared.replace(/सुबह|दोपहर|शाम|रात|बजकर|मिनट|बजे|डिग्री|प्रतिशत|रुपये|और/g, '')) || sure * 4 >= latin.length;

  return prepared
    .replace(/[A-Za-z]+/g, (word) => {
      const key = word.toLowerCase();
      return isHindi || word === 'Sir' ? (HINDI.get(key) ?? word) : word;
    })
    // "shaam 5:00 pm" already names the part of the day
    .replace(/(सुबह|दोपहर|शाम|रात)\s+(?=(?:सुबह|दोपहर|शाम|रात)\s+\d)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

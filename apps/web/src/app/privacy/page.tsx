import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Page } from '../ui';

export const metadata: Metadata = { title: 'What we keep · Ask Twice' };

export default function PrivacyPage() {
  return (
    <Page
      title="What we keep, and who sees it"
      intro={
        <>
          <p>We keep each message for 7 days, and never use it to train our model.</p>
          <p className="mt-3">
            <a href="#hi" className="text-ink underline underline-offset-5" lang="hi">
              हिन्दी में पढ़िए
            </a>
          </p>
        </>
      }
    >
      <Part title="Messages you send us">
        <p>
          We store the text and pictures encrypted, and delete them after 7 days. Our own model
          reads them on our own server. We never use them to train it.
        </p>
        <p>
          We also back up the server in case it breaks. Whatever we delete is gone from the backups
          at most 4 days later.
        </p>
        <p>
          The guardians of your family can see every message. When a message says it’s from a
          relative, that relative sees it too, because we ask them about it.
        </p>
      </Part>
      <Part title="What stays longer">
        <p>
          We keep what we read from a message: who it said it was from, how much it asked for, where
          the money was to go and what made it suspicious. We also keep what your family answered
          and when.
        </p>
        <p>
          For everyone in the family we keep a name, an email address, a language and how they’re
          related. All of this stays until a guardian deletes the family, even for people who have
          been removed from it.
        </p>
      </Part>
      <Part title="Companies that help us">
        <ul className="list-disc space-y-2 pl-6">
          <li>
            Agentboxd carries our email. It checks what comes in for scams with its own AI. It
            deletes its copies after 7 days, and they stay in its backups for 14 days more. Messages
            you send us on this site don’t go through it.
          </li>
          <li>
            SSOJet signs you in. Your fingerprint or face never leaves your phone, so neither they
            nor we get it.
          </li>
          <li>Our server is in the United States, rented from Microsoft Azure.</li>
        </ul>
      </Part>
      <Part title="Deleting it">
        <p>
          A guardian can delete the family on the People page. The messages go right away, and
          names, addresses and the inbox within a day. If you aren’t a guardian, ask one. A demo
          family is deleted after a day by itself.
        </p>
      </Part>

      <div lang="hi" id="hi" className="mt-16 scroll-mt-6">
        <Part title="आपके भेजे हुए संदेश">
          <p>
            हम संदेश और तस्वीरें एन्क्रिप्ट करके रखते हैं और 7 दिन बाद मिटा देते हैं। उन्हें हमारे अपने सर्वर पर हमारा
            अपना मॉडल पढ़ता है। हम उनसे मॉडल को कभी नहीं सिखाते।
          </p>
          <p>
            सर्वर ख़राब हो जाए तो उसके लिए हम बैकअप भी रखते हैं। जो हम मिटाते हैं, वह ज़्यादा से ज़्यादा 4 दिन बाद
            बैकअप से भी मिट जाता है।
          </p>
          <p>
            आपके परिवार के गार्जियन हर संदेश देख सकते हैं। जब किसी संदेश में लिखा हो कि वह किसी रिश्तेदार का है, तो
            हम उनसे पूछते हैं, इसलिए वे भी उसे देखते हैं।
          </p>
        </Part>
        <Part title="जो ज़्यादा समय तक रहता है">
          <p>
            संदेश में किसका नाम था, कितने पैसे मांगे गए, कहां भेजने को कहा गया, उसमें क्या शक वाली बात थी, और आपके
            परिवार ने कब क्या जवाब दिया।
          </p>
          <p>
            परिवार के हर सदस्य का नाम, ईमेल पता, भाषा और रिश्ता। यह सब तब तक रहता है, जब तक कोई गार्जियन
            परिवार को मिटा न दे, उनका भी जिन्हें परिवार से हटाया जा चुका है।
          </p>
        </Part>
        <Part title="जो कंपनियां हमारी मदद करती हैं">
          <ul className="list-disc space-y-2 pl-6">
            <li>
              Agentboxd हमारे ईमेल पहुंचाता है। वह आने वाले ईमेल को अपने AI से जांचता है। वह उनकी कॉपी 7 दिन बाद
              मिटा देता है, पर उसके बैकअप में वे 14 दिन और रहती हैं। जो संदेश आप इस साइट पर भेजते हैं, वे उसके पास
              नहीं जाते।
            </li>
            <li>
              SSOJet से आप साइन इन करते हैं। आपका फ़िंगरप्रिंट या चेहरा आपके फ़ोन से बाहर नहीं जाता, न उनके पास, न
              हमारे पास।
            </li>
            <li>हमारा सर्वर अमेरिका में है और Microsoft Azure से किराए पर लिया हुआ है।</li>
          </ul>
        </Part>
        <Part title="सब कुछ मिटाना">
          <p>
            गार्जियन “People” पेज से परिवार को मिटा सकते हैं। संदेश तुरंत मिट जाते हैं। नाम, पते और इनबॉक्स एक दिन
            के अंदर। अगर आप गार्जियन नहीं हैं, तो उनसे कहिए।
          </p>
        </Part>
      </div>
    </Page>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-9 grid gap-3 border-ink border-t-2 pt-4">
      <h2 className="subtitle">{title}</h2>
      {children}
    </section>
  );
}

'use client';

import { useQuery } from 'convex/react';
import { RetentionNote } from '@/components/settings/Retention';
import { inEnglish } from '@/components/store/english';
import { cutInGerman, inGerman } from '@/components/store/german';
import { Segmented } from '@/components/ui/Choices';
import { Hint } from '@/components/ui/Message';
import { Page, PageLoading, Section } from '@/components/ui/Page';
import { PrintButton } from '@/components/ui/PrintButton';
import { api } from '@/convex/_generated/api';
import { useInAddress } from '@/lib/useInAddress';

export default function WhatWeStorePage() {
  const facts = useQuery(api.settings.whatWeStore);
  const [isGerman, setIsGerman] = useInAddress('lang', 'de');
  if (!facts) return <PageLoading title={isGerman ? 'Was wir speichern' : 'What we store'} />;
  const text = isGerman ? inGerman(facts) : inEnglish(facts);
  const cut = cutInGerman(facts);
  return (
    <div lang={isGerman ? 'de' : 'en'}>
      <Page
        title={text.title}
        intro={text.intro}
        actions={
          <>
            <div className="print:hidden">
              <Segmented<'en' | 'de'>
                label="Language of this page"
                value={isGerman ? 'de' : 'en'}
                onChange={(language) => setIsGerman(language === 'de')}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'de', label: 'Deutsch' },
                ]}
              />
            </div>
            <PrintButton />
          </>
        }
      >
        {isGerman ? cut && <Hint>{cut}</Hint> : <RetentionNote />}
        {[text.recorded, text.notRecorded, text.whoSees, text.howLong].map(({ title, points }) => (
          <Section key={title} title={title}>
            <ul className="grid max-w-prose list-disc gap-1.5 pl-4.5 marker:text-soft">
              {points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </Section>
        ))}
        <Section title={text.services.title}>
          <dl className="divide-y divide-line border-y border-line">
            {text.services.receives.map(({ name, what }) => (
              <div key={name} className="grid gap-x-6 py-2.5 sm:grid-cols-[8rem_1fr]">
                <dt className="font-medium">{name}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 max-w-prose text-soft">{text.services.note}</p>
        </Section>
      </Page>
    </div>
  );
}

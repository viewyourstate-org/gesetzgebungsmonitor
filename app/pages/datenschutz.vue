<script setup lang="ts">
/**
 * Datenschutzerklärung — Art 13 and 14 GDPR.
 *
 * Deliberately no generated text: almost every standard clause (cookies,
 * analytics, newsletter, social-media plugins, server logs kept for 7 days)
 * describes something this project does not do. A statement claiming
 * processing that does not happen is as wrong as one that conceals some.
 *
 * It names the kind, never the inventory (29.12.2026, maintainer;
 * docs/decisions/legal.md, „The legal pages name the kind, never the
 * inventory"): whose data, what kind, what for, from where, to whom, how
 * long, and what stays in the reader's browser. Which cache holds which
 * document of which Land for how long, and the keys the count uses, stand
 * at the code; `/zugriffe` shows what is counted. A sentence that a
 * refactoring could make untrue without anything changing for a person is
 * too detailed for this page.
 *
 * Evidence for the claims here, so it can be changed along at the next
 * infrastructure change:
 *   - no access logs: the Caddyfile in deploy/bootstrap.sh has no `log`
 *     directive in a site block, and without one Caddy writes no access log;
 *     its error lines lose the whole request, the IP address with it, to
 *     the global log filter there (01.12.2026);
 *   - the IP address in memory for a while after the request (01.12.2026):
 *     server/utils/http/rateLimit.ts keeps it (an IPv6 address as its /64)
 *     with a count and a time, and a timer sweeps every minute
 *     (server/utils/http/limiters.ts): four minutes at the longest. The
 *     sentence says „höchstens wenige Minuten“ (maintainer) and no figure,
 *     which would tie the page to a setting. A longer budget or interval
 *     makes the sentence untrue (tests/rateLimit.test.ts);
 *   - no third parties at runtime: the fonts live in public/fonts, no CDN,
 *     no analytics service;
 *   - page views counted as daily sums and nothing else:
 *     server/plugins/zaehlung.ts and server/utils/zaehlung/. Every key
 *     comes from a closed set (the class of the page, the subscription, a
 *     filter value of a list's feed and never the combination, the kind of
 *     program and its provider); the referrer's host is the one free word;
 *     the search term counts only as `gesetzt`; of a user agent only what
 *     is read off it is kept, the kind of program and the subscribers a
 *     listed feed service states. No address, no user agent, no cookie is
 *     stored, and the one time a day carries is when it was last written.
 *     Published on /zugriffe, which says what each figure counts;
 *   - no cookie, and in the browser only the reader's own „Gelesen" marks
 *     (19.12.2026, maintainer; `app/utils/readMarks.ts`). The house rule
 *     `no-cookie` (scripts/rules/houseRules.ts) fails on useCookie,
 *     setCookie, document.cookie, a Set-Cookie header and any browser
 *     storage outside that one file, so the sentence cannot turn untrue
 *     unnoticed;
 *   - „Feedback zum Monitor" (30.11.2026), shown only where the feature is
 *     on (`siteFeedback`): what an entry carries and what it never carries,
 *     shared/utils/siteFeedback.ts and server/utils/siteFeedback/; the days
 *     on the server are printed from `SITE_FEEDBACK_KEEP_DAYS`, so the
 *     figure cannot drift from what the app deletes; the one reading, the
 *     local model and the deletion of the original, scripts/feedback/; what
 *     stands in the public file beside a rewrite (02.12.2026, maintainer):
 *     the month, the page and the claim, `SiteFeedbackEntry` in
 *     shared/utils/siteFeedbackData.ts, the last two only where they are
 *     the site's own (`publishedParts`, scripts/feedback/entriesFile.ts), so
 *     an entry can stand there without them; the
 *     round at the end of each month, .claude/skills/feedback-round. The
 *     section names the AI service because the rewrites go to it, and the
 *     bullet under „Was nicht passiert" carries the exception for the same
 *     reason: both change together. No person is named: it is „jemand aus
 *     dem Verein" (maintainer, 30.11.2026), which stays true whoever reads.
 *     This section stays as detailed as it is: free text a reader writes is
 *     the one place where the monitor receives personal data it did not
 *     ask for, publishes a rewrite and sends it out of the EU
 *     (docs/decisions/legal.md, „What `/datenschutz#feedback` … must say");
 *   - the workshops' video room (23.12.2026, maintainer): a link on
 *     `/workshop` and nothing embedded, its provider in
 *     shared/utils/workshop.ts. That nobody records is the Verein's own
 *     practice, held by no code: a recording needs this sentence changed
 *     first;
 *   - processors and locations: deploy/infrastructure.md;
 *   - what the server holds of the sources, one sentence under „Hosting":
 *     the caches and the documents' disk (docs/decisions/foundations.md,
 *     „Caches and memory"), the last list of Stellungnahmen of each
 *     Ministerialentwurf (server/utils/parliament/lastgood.ts), the facts
 *     of the maps (server/utils/cache/factStore.ts), what is read of the
 *     Landtage of Steiermark and Burgenland (stmkPastStore.ts,
 *     bgldLandtagStore.ts) and the daily copy of what some Länder take
 *     offline, which has no expiry (deploy/bin/laender-archive.mjs). The
 *     two limits the sentence states: no text of a Stellungnahme „soweit
 *     sie als solche bezeichnet sind" (the documents' disk never holds one,
 *     and `withheldReason` in the archive job; the condition, because a
 *     Land lists files without saying what they are), and no private
 *     person's name in a list stored as a file (lastgood.ts writes what the
 *     classifier lets through, and server/plugins/lastGoodStatements.ts
 *     deletes at every start what a newer classifier withholds). „Als
 *     Datei", because the Länder's pages that list Stellungnahmen lie in
 *     memory as the Land served them (`fetchLandStatementsPage`,
 *     server/utils/laender/sources.ts);
 *   - private individuals without names: server/utils/parliament/privacy.ts
 *     for Parliament and the Länder, `namedOrganisationOf` in
 *     server/utils/eu/portalFeedback.ts for the Commission's portal, whose
 *     names stay in memory alone, six hours at most (`FEEDBACK_NAMES_TTL_S`,
 *     docs/decisions/eu-feedback.md: a figure that stays, because it is how
 *     long a name is kept), and docs/decisions/anliegen.md, „Who is named",
 *     for who is never named there.
 * Art 14 (names from the official sources) is the part standard texts do not
 * know at all — here it is the actual content, in one section (`names`),
 * which is also where the pages' „Warum ohne Namen" links lead. Its sources
 * are named by group and stand one by one on `/quellen`. Since 29.12.2026
 * (maintainer) it says why nobody named is told one by one (Art 14 Abs 5
 * lit b), how long the names stay, and the right to object in a paragraph
 * of its own (Art 21 Abs 4). How long: shown with their procedure, and
 * without an expiry where a file holds them, which is the organisations
 * in a Ministerialentwurf's last list of Stellungnahmen (lastgood.ts) and
 * the deputy without a Klub whose vote Burgenland's register gives by
 * name (bgldLandtagStore.ts). A new file that holds a name is covered; a
 * name that is deleted after a time needs the sentence changed.
 */
import { isSiteFeedbackOn, SITE_FEEDBACK_KEEP_DAYS } from '#shared/utils/siteFeedback'
import { REPORT_LABEL_DE } from '~/utils/contact'
import { PAGE_NAME_DE } from '#shared/utils/pageNames'
import { WORKSHOP_PATH } from '#shared/utils/workshop'

usePageSeo({
  title: PAGE_NAME_DE['/datenschutz'],
  description:
    'Welche Daten der Gesetzgebungsmonitor verarbeitet: kein Tracking, keine Zugriffsprotokolle, Seitenaufrufe nur als Summe je Tag, kein Cookie – und warum Privatpersonen nicht namentlich genannt werden.',
})

const contact = useContact()
const siteFeedback = isSiteFeedbackOn(useRuntimeConfig().public.siteFeedback)
</script>

<template>
  <div class="mx-auto w-full max-w-2xl">
    <h1 class="page-title">
      {{ PAGE_NAME_DE['/datenschutz'] }}
    </h1>
    <p class="mt-4 leading-relaxed text-ink-secondary">
      Der Monitor kennt keine Konten, bindet keine Drittanbieter ein und
      führt keine Zugriffsprotokolle. Er zählt Seitenaufrufe, aber nur als
      Summe je Tag. Er setzt kein Cookie.
      <template v-if="siteFeedback">Einen Text speichert er nur, wenn Sie ihm Feedback schreiben.</template>
      Deshalb ist diese
      Erklärung kurz – und sie beschreibt nur, was tatsächlich passiert.
    </p>

    <!-- The controller is the Medieninhaber, the Verein since 25.11.2026:
         one block for both pages (`PublisherAddress`). -->
    <ProseSection id="controller" heading="Verantwortlicher" first>
      <PublisherAddress />
      <p>
        Ein Datenschutzbeauftragter ist nicht bestellt; die Voraussetzungen
        des Art 37 DSGVO liegen nicht vor. Die vollständigen Angaben zum
        Medieninhaber stehen im
        <NuxtLink to="/impressum" class="link-inline">Impressum</NuxtLink>.
      </p>
    </ProseSection>

    <ProseSection id="visit" heading="Beim Aufruf dieser Website">
      <p>
        Damit eine Seite ausgeliefert werden kann, verarbeitet der Server
        technisch notwendig die IP-Adresse des Geräts, die angefragte
        Adresse und die vom Browser mitgeschickten Angaben. Die
        angefragte Adresse und die Angaben des Browsers werden nur für die
        Dauer der Anfrage verarbeitet. Die IP-Adresse bleibt danach noch kurz
        im Arbeitsspeicher, höchstens wenige Minuten, damit der Server zu viele
        Anfragen von einer Adresse begrenzen kann. Diese Daten werden
        <strong class="font-semibold text-ink">nicht protokolliert</strong>:
        Der Webserver führt kein Zugriffsprotokoll. Es entsteht also keine
        Aufzeichnung, wer wann welche Seite aufgerufen hat.
      </p>
      <p>
        Rechtsgrundlage ist Art 6 Abs 1 lit f DSGVO – das berechtigte
        Interesse, eine Website betreiben und gegen Angriffe schützen zu
        können. Die Verbindung ist durchgehend TLS-verschlüsselt.
      </p>
      <p>
        Was bleibt, ist eine Zahl: Der Aufruf erhöht die Zählung der
        Seitenaufrufe des Tages, beschrieben im nächsten Abschnitt.
      </p>
    </ProseSection>

    <ProseSection id="zaehlung" heading="Zählung der Seitenaufrufe">
      <p>
        Der Monitor zählt Abrufe, aber nur als Summen je Tag: wie oft eine Art
        von Seite – etwa „Entwürfe des Bundes“, nie der einzelne Entwurf –,
        ein Feed oder ein Kalender abgerufen wurde, von welcher Domain
        Besuche kamen und welche Art von Programm zugegriffen hat.
        Zusammengefasst stehen die Zahlen unter
        <NuxtLink to="/zugriffe" class="link-inline">Zugriffe auf den Monitor</NuxtLink>;
        dort steht auch, was jede zählt.
      </p>
      <p>
        Gespeichert werden dabei keine IP-Adresse, kein Cookie, keine
        Gerätemerkmale und keine Kennung, und zu keinem Aufruf ein Zeitpunkt
        genauer als der Tag. Zu jedem Tag steht nur, wann seine Zahlen
        zuletzt geschrieben wurden. Von der verweisenden Seite bleibt nur die
        Domain, also etwa <code>www.parlament.gv.at</code>, nicht die
        Unterseite; von einem Suchbegriff nur, dass einer gesetzt war, nie
        seine Wörter; von den Filtern eines Feeds jeder Wert für sich, nie
        ihre Zusammenstellung. Die Browserangabe (User-Agent), an der der
        Server ein Programm erkennt, wird gelesen, aber nicht gespeichert.
        Gespeichert wird nur, was er aus ihr abliest: die Art des Programms,
        bei bekannten Anbietern der Anbieter und bei Feeddiensten die Zahl
        der Abonnements, die der Dienst selbst nennt. Einzelne Besuche
        lassen sich aus den Zahlen nicht rekonstruieren.
      </p>
      <p>
        Die gespeicherten Zahlen sind keine personenbezogenen Daten. Dass
        Browserangabe und verweisende Adresse während der Anfrage kurz
        ausgewertet werden, gehört zur Verarbeitung beim Aufruf und stützt
        sich auf dieselbe Rechtsgrundlage, Art 6 Abs 1 lit f DSGVO – das
        berechtigte Interesse zu wissen, ob und wie der Monitor genutzt wird.
      </p>
    </ProseSection>

    <ProseSection id="does-not-happen" heading="Was nicht passiert">
      <ul>
        <li>Kein Cookie. Im Browser bleibt nur, was Sie selbst als „Gelesen“ markieren.</li>
        <li>
          Kein Tracking, keine Analytik-Dienste, keine Profilbildung, keine
          automatisierte Entscheidungsfindung.
        </li>
        <li>
          Keine Ressourcen von Drittanbietern: keine fremden Schriften, kein
          CDN, keine eingebetteten Karten, Videos oder Social-Media-Elemente.
        </li>
        <li>Keine Benutzerkonten und keine Registrierung.</li>
        <li>
          Keine Weitergabe von Daten an Dritte und keine Übermittlung in
          Drittstaaten außerhalb der EU, mit {{ siteFeedback ? 'zwei Ausnahmen' : 'einer Ausnahme' }}: die Kopie von E-Mails, beschrieben unter
          <NuxtLink to="#mail" class="link-inline">„Kontaktaufnahme per E-Mail“</NuxtLink><template v-if="siteFeedback">, und die Neufassungen von Feedback, beschrieben unter
            <NuxtLink to="#feedback" class="link-inline">„Feedback zum Monitor“</NuxtLink></template>.
        </li>
      </ul>
      <p>
        Die Daten der amtlichen Quellen holt der Server selbst. Der Aufruf
        einer Seite erzeugt also keine Verbindung des Geräts zu
        parlament.gv.at oder einer anderen Quelle – dort wird nicht sichtbar,
        wer welchen Entwurf liest. Erst ein Klick auf einen Quellenlink führt
        dorthin; dann gelten die Bestimmungen der jeweiligen Seite.
      </p>
      <p>
        In der Google Search Console sieht der Verein, wie oft der Monitor in
        der Google-Suche erscheint und bei welchen Suchbegriffen. Auf den
        Seiten läuft dafür nichts, und der Monitor übermittelt Google keine
        Daten über Besuche.
      </p>
    </ProseSection>

    <ProseSection id="feeds" heading="RSS-Feed & Fristen-Kalender">
      <p>
        Feed und Kalender werden bewusst ohne Anmeldung angeboten: Das
        Programm auf dem Gerät ruft die Adresse regelmäßig ab, genau wie
        eine normale Seite. Es gibt keine Abonnentenliste und keine
        E-Mail-Adressen. Die Abrufe fließen in die
        <a href="#zaehlung" class="link-inline">Zählung</a> ein; wie viele
        Personen abonniert haben, lässt sich daraus nicht ablesen.
      </p>
      <p>
        Wer über einen Dienst im Netz abonniert, etwa Google Kalender, lässt
        diesen Dienst die Adresse abrufen, nicht das eigene Gerät. In ihr
        stehen die gewählten Filter und, wenn einer gesetzt ist, der
        Suchbegriff. Es gelten dann die Bestimmungen des Dienstes.
      </p>
    </ProseSection>

    <ProseSection id="mail" heading="Kontaktaufnahme per E-Mail">
      <p>
        Wer an <a :href="contact.mailto" class="link-inline">{{ contact.email }}</a> schreibt, übermittelt damit
        Absenderadresse, Betreff und Inhalt der Nachricht. Diese werden nur
        verwendet, um zu antworten, Hinweisen nachzugehen und Gespräche zu
        vereinbaren, für die sich jemand meldet. Rechtsgrundlage ist
        Art 6 Abs 1 lit f DSGVO (berechtigtes Interesse an der Beantwortung
        von Anfragen und an richtigen Angaben im Monitor). Die Nachrichten
        werden gelöscht, sobald sie nicht mehr gebraucht werden, spätestens
        nach zwei Jahren.
      </p>
      <p>
        Die Nachrichten liegen in einem Postfach bei der INWX GmbH (Berlin,
        Deutschland); dorthin wird auch weitergeleitet, was an die frühere
        Adresse des Monitors geht. Von jeder Nachricht geht eine Kopie an ein
        privates Postfach bei GMX (Deutschland).
      </p>
    </ProseSection>

    <!-- 30.11.2026, with the form. Only where the feature is on: a copy
         without the form takes no entry and must not describe one. The
         days are the constant the app deletes by. -->
    <ProseSection v-if="siteFeedback" id="feedback" heading="Feedback zum Monitor">
      <p>
        Wer dem Monitor über
        <SiteFeedbackLink />
        schreibt, übermittelt den Text, die Adresse der Seite, von der aus
        geschrieben wurde, und den Zeitpunkt. Wer das Feld über „{{ REPORT_LABEL_DE }}“ öffnet,
        übermittelt außerdem, worauf sich der Hinweis bezieht, etwa
        „Markierung“. Ein Name oder eine E-Mail-Adresse wird nicht
        abgefragt, und zum Text wird keine IP-Adresse gespeichert.
      </p>
      <p>
        Die Texte liegen auf dem Server, bis sie gelesen sind, längstens
        {{ SITE_FEEDBACK_KEEP_DAYS }} Tage. Jemand aus dem Verein liest jedes Feedback einmal. Dabei
        schlägt ein Sprachmodell auf dem Rechner dieser Person eine
        Neufassung in eigenen Worten vor, die keine Namen, keine
        Kontaktdaten und nichts enthalten soll, woran man eine Person
        erkennt. Das Sprachmodell läuft nur auf diesem Rechner; der
        ursprüngliche Text wird an keinen Dienst gesendet, auch an keinen
        KI-Dienst. Die Person prüft jede Neufassung am ursprünglichen Text
        und entscheidet, ob sie übernommen wird. Der ursprüngliche Text wird
        danach gelöscht und nirgends sonst gespeichert.
        Die Neufassung liegt im öffentlichen
        Quellcode des Monitors und ist damit veröffentlicht. Mit ihr stehen
        dort der Monat, die Adresse der Seite und, bei einem Hinweis über
        „{{ REPORT_LABEL_DE }}“, worauf er sich bezieht. Am Ende jedes
        Monats ordnet ein KI-Dienst (Anthropic, USA) die Neufassungen zu
        Anliegen und entwirft, was aus ihnen geworden ist; das erscheint auf
        der Seite
        <NuxtLink to="/feedback" class="link-inline">„Feedback und Änderungen“</NuxtLink>,
        nachdem jemand aus dem Verein es gelesen hat. Rechtsgrundlage ist
        Art 6 Abs 1 lit f DSGVO (berechtigtes Interesse an der Verbesserung
        des Monitors).
      </p>
    </ProseSection>

    <!-- 23.12.2026, with `/workshop`: the one service readers are asked into. -->
    <ProseSection id="workshops" heading="Workshops">
      <p>
        <NuxtLink :to="WORKSHOP_PATH" class="link-inline">Workshops</NuxtLink>
        finden in einem Videoraum von Freifunk München statt. Das ist ein
        eigener Dienst mit eigener Datenschutzerklärung; der Monitor verlinkt
        ihn nur. Der Verein zeichnet Workshops nicht auf.
      </p>
    </ProseSection>

    <!-- 25.11.2026: the account is a person's, not the Medieninhaber's. The
         Verein has none yet; `/impressum#shares` says why. -->
    <ProseSection id="donations" heading="Spenden">
      <p>
        Wer per Überweisung spendet, übermittelt Name, IBAN und Betrag an das
        private Konto von Manuel Meindl, nicht an den Verein. Diese Angaben
        stehen nur in seinem Kontoauszug und werden nicht weiterverwendet.
        Liberapay ist ein
        eigener Dienst mit eigener Datenschutzerklärung; der Monitor
        verlinkt ihn nur.
      </p>
    </ProseSection>

    <!-- 29.12.2026 (maintainer): what the server holds of the sources is one
         sentence with its purposes and its two limits. Until then the
         section listed each cache and file with its Land, its fields and its
         duration, none of them personal data but for the names, which
         `#names` covers; the list changed with almost every reader. -->
    <ProseSection id="hosting" heading="Hosting">
      <p>
        Die Website läuft auf einem Server der netcup GmbH (Karlsruhe,
        Deutschland) im Rechenzentrum Nürnberg. Domains, DNS und das
        E-Mail-Postfach liegen bei der INWX GmbH (Berlin,
        Deutschland). Beide sind Auftragsverarbeiter im Sinn des Art 28
        DSGVO und verarbeiten ausschließlich innerhalb der EU.
      </p>
      <p>
        Eine eigene Datenbank gibt es nicht. Was der Monitor aus den
        amtlichen Quellen liest – Angaben zu den Verfahren und
        veröffentlichte Dokumente –, hält der Server im Arbeitsspeicher und
        zum Teil als Datei, manches ohne Ablaufdatum: damit Seiten schnell
        antworten, damit der Monitor die Quellen nicht öfter fragt als nötig,
        damit Seiten auch dann etwas zeigen, wenn eine Quelle nicht
        antwortet, und damit erhalten bleibt, was eine Quelle wieder aus dem
        Netz nimmt. Texte von Stellungnahmen speichert er nicht, soweit sie
        als solche bezeichnet sind, und Listen von Stellungnahmen als Datei
        nur ohne die Namen von Privatpersonen. Wie der Monitor mit Namen aus
        den Quellen umgeht, steht im nächsten Abschnitt.
      </p>
      <p>
        Die Zählung der Seitenaufrufe liegt als eine kleine Datei je Tag auf
        demselben Server.
        <template v-if="siteFeedback">Feedback zum Monitor liegt dort, bis es gelesen ist, längstens {{ SITE_FEEDBACK_KEEP_DAYS }} Tage.</template>
      </p>
    </ProseSection>

    <ProseSection id="names" heading="Namen aus den amtlichen Quellen">
      <p>
        Stellungnahmen kommen auch von Privatpersonen, und die amtlichen
        Quellen veröffentlichen ihre Namen. Das ist kein Grund, sie
        weiterzuverbreiten:
        <strong class="font-semibold text-ink">Der Monitor nennt keine
          Privatperson, die eine Stellungnahme einbringt.</strong>
        Ihre Stellungnahmen stehen „Ohne Namen“ und werden gezählt.
      </p>
      <ul>
        <li>
          Im Zweifel steht eine Stellungnahme ohne Namen – auch die einer
          Organisation, die der Monitor nicht sicher als solche erkennt.
        </li>
        <li>
          Namentlich genannt werden Organisationen – Kammern, Verbände,
          Vereine, Behörden, Unternehmen – und Ministerien als Absender von
          Entwürfen, dazu das Mitglied der Bundesregierung, das einen
          Entwurf übermittelt hat, in dieser amtlichen Funktion.
          Rechtsgrundlage ist Art 6 Abs 1 lit f DSGVO: das
          öffentliche Interesse an der Nachvollziehbarkeit von Gesetzgebung
          überwiegt, weil es um die Beteiligung an einem öffentlichen
          Verfahren geht, nicht um private Lebensführung.
        </li>
        <li>
          Wer ein öffentliches Amt hat, wird für eine eigene Handlung in
          diesem Amt genannt, so wie die amtliche Quelle es tut: Mitglieder
          des Nationalrates, des Bundesrates, eines Landtages und der
          Regierungen, Staatssekretärinnen und Staatssekretäre, die
          Präsidentin oder der Präsident des
          Rechnungshofes, Volksanwältinnen und Volksanwälte. Eigene
          Handlungen sind etwa eine Wortmeldung in einer Debatte oder eine
          Stimme ohne Klub. Was ein Klub gemeinsam tut, etwa einen Antrag
          einbringen oder abstimmen, steht beim Klub. Der
          Monitor zählt, reiht und filtert nichts nach Personen.
          Rechtsgrundlage wie oben.
        </li>
        <li>
          Bei Petitionen und Bürgerinitiativen nennt der Monitor nicht, wer
          sie als Erste oder Erster unterzeichnet hat, und die Liste der
          Unterstützenden liest er nicht. Bei Volksbegehren nennt er die
          Bevollmächtigten und ihre Stellvertretung nicht. Wen ein Ausschuss
          des Nationalrates als Auskunftsperson anhört, nennt der Monitor
          nicht. Den Text des Ausschussberichts liest er beim Abruf und
          speichert ihn nicht.
        </li>
        <li>
          Titel und Überschriften der Parlamentskorrespondenz zitiert der
          Monitor unverändert, den Wortlaut eines Volksbegehrens zeigt er,
          wie ihn der Nationalrat abdruckt. Diese und andere wörtlich
          übernommene amtliche Texte können Personen nennen, auch solche
          ohne öffentliches Amt.
        </li>
        <li>
          Wer der Europäischen Kommission eine Rückmeldung gegeben hat, liest
          der Monitor erst, wenn jemand auf der Seite eines Vorhabens zu
          dieser Liste kommt. Er nennt nur Organisationen; ihre Namen hält er
          höchstens sechs Stunden im Arbeitsspeicher und speichert sie nicht.
        </li>
        <li>
          Es werden keine Profile gebildet und keine Personen über Verfahren
          hinweg verknüpft. Texte von Stellungnahmen gibt der Monitor nicht
          wieder.
        </li>
      </ul>
      <p>
        Weil diese Daten nicht bei den Betroffenen erhoben wurden, gilt
        Art 14 DSGVO. Die Genannten einzeln zu benachrichtigen wäre
        unverhältnismäßig (Art 14 Abs 5 lit b DSGVO); deshalb steht diese
        Information hier. Die Daten stammen aus öffentlich zugänglichen
        amtlichen Quellen: aus dem Rechtsinformationssystem des Bundes, von
        der Parlamentsdirektion
        (<ExternalLink
          href="https://www.parlament.gv.at/recherchieren/open-data/"
          class="link-inline"
        >parlament.gv.at</ExternalLink>), von Ländern und Landtagen und von
        der Europäischen Kommission. Jede dieser Quellen steht mit ihrer
        Adresse unter
        <NuxtLink to="/quellen" class="link-inline">Quellen und Lizenzen</NuxtLink>.
        Eine Löschfrist gibt es für diese Namen nicht. Der Monitor zeigt
        sie, solange er das Verfahren zeigt, zu dem sie gehören; wo sie
        dafür in einer Datei auf dem Server liegen, bleiben sie dort ohne
        Ablaufdatum. Nur die Namen aus dem Portal der Kommission hält er
        höchstens sechs Stunden.
      </p>
      <p>
        Wer findet, dass ein Name hier nicht stehen sollte, bekommt das ohne
        Diskussion korrigiert – eine kurze
        E-Mail an
        <a
          :href="contact.mailto"
          class="link-inline"
        >{{ contact.email }}</a>
        genügt. Bei der Quelle bleibt der Eintrag davon unberührt; dafür ist
        sie zuständig.
      </p>
    </ProseSection>

    <ProseSection id="rights" heading="Rechte der Betroffenen">
      <p>
        Es besteht das Recht auf Auskunft (Art 15), Berichtigung (Art 16),
        Löschung (Art 17), Einschränkung der Verarbeitung (Art 18) und
        Datenübertragbarkeit (Art 20 DSGVO). Eine
        formlose Nachricht an
        <a
          :href="contact.mailto"
          class="link-inline"
        >{{ contact.email }}</a>
        reicht.
      </p>
      <!-- 29.12.2026: a paragraph of its own. Art 21 Abs 4 DSGVO wants the
           right to object pointed out apart from the other information; it
           stood in the list above. -->
      <p>
        Einer Verarbeitung, die sich auf berechtigte Interessen stützt
        (Art 6 Abs 1 lit f DSGVO), können Sie jederzeit widersprechen
        (Art 21 DSGVO); eine Nachricht an dieselbe Adresse genügt.
      </p>
      <p>
        Unabhängig davon besteht ein Beschwerderecht bei der
        <ExternalLink
          href="https://www.dsb.gv.at"
          class="link-inline"
        >österreichischen Datenschutzbehörde</ExternalLink>, Barichgasse 40–42, 1030 Wien,
        <a href="mailto:dsb@dsb.gv.at" class="link-inline">dsb@dsb.gv.at</a>.
      </p>
    </ProseSection>

    <ProseSection id="version" heading="Stand">
      <p>
        29. Dezember 2026. Ändert sich etwas an der Verarbeitung, wird diese
        Erklärung vorher angepasst.
      </p>
    </ProseSection>
  </div>
</template>

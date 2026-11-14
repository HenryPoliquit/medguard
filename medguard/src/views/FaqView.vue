<template>
  <div>
    <div class="page-narrow">
      <PageHeader
        title="Frequently asked questions"
        description="Short answers about what MedGuard does, where its information comes from and what it keeps."
      />

      <nav class="page-contents" aria-label="On this page">
        <ul>
          <li><a href="#about-medguard">About MedGuard</a></li>
          <li><a href="#finding-a-medicine">Finding a medicine</a></li>
          <li><a href="#checking-interactions">Checking interactions</a></li>
          <li><a href="#reference-chat">Reference chat</a></li>
          <li><a href="#your-account">Your account</a></li>
        </ul>
      </nav>

      <div class="prose">
        <h2 id="about-medguard">About MedGuard</h2>

        <PhoneFold heading="h3" title="What is MedGuard?" open>
          <p>
            MedGuard is a drug-interaction reference for pharmacists, doctors and nurses, built for
            Philippine pharmacies. It checks medicines against published interaction data and shows
            what is on record about each one: its brands by country, its forms and strengths, its
            drug class and its formulary listing.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Does MedGuard give medical advice?">
          <p>
            No. MedGuard does not give medical advice. It shows what published sources record, and it
            never says which medicine to take or how much. For a question about your own medicines,
            ask your pharmacist or doctor.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Where does the information come from?">
          <p>
            Interactions come from DDInter 2.0. Generic names and drug classes come from RxNorm and
            RxClass. Brands come from the Philippine FDA’s register, Singapore’s Health Sciences
            Authority and RxNorm for the US. Formulary listings come from the Philippine Department of
            Health, and US boxed warnings and storage text from FDA labels published by openFDA. The
            <RouterLink to="/about">About page</RouterLink> credits each one.
          </p>
        </PhoneFold>

        <h2 id="finding-a-medicine">Finding a medicine</h2>

        <PhoneFold heading="h3" title="Why can’t I find a medicine or brand?">
          <p>
            MedGuard holds the medicines in DDInter 2.0, and brands from three countries: the
            Philippines, Singapore and the US. A brand from anywhere else is not on file. MedGuard also
            holds back a registered product when it cannot match every ingredient to DDInter.
            Searching for one of those says so, and says why.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Does “registered” mean a pharmacy has it?">
          <p>
            Not necessarily. A registration means the regulator has authorised the product, not that
            it is on a pharmacy shelf today. MedGuard says “registered” for the Philippines and
            Singapore. The US list records products sold, so MedGuard says “sold” there.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Why do some boxes have a photo?">
          <p>
            A photo shows an example of that box, so it can be recognised. Only some boxes have one,
            and having one says nothing about how good or common a medicine is. The box in your hand
            may look different, so read its label.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Can I send a photo of a box?">
          <p>
            Only a doctor, nurse or pharmacist whose application for professional access the
            administrator approved can send one, with “Add a photo of this box” on the Brand page of
            a box that has no photo yet. Each photo is reviewed before it appears, and one that is not
            used is deleted. You can withdraw a photo you sent from your Account page while it is
            still waiting, and it is deleted at once.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Why does one brand name show different medicines?">
          <p>
            Brands are national, and one name can be a different medicine in each country. Levitra is
            levetiracetam in the Philippines and vardenafil in the US. MedGuard always shows a brand’s
            country and ingredients, and asks which one you mean rather than picking for you.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Why does a boxed warning come from a US label?">
          <p>
            US prescribing labels are the only labels MedGuard reads, so a boxed warning is always
            marked as the US label, and Philippine and Singapore labels may differ. Do not stop or
            change a medicine because of it. Talk to your pharmacist or doctor.
          </p>
        </PhoneFold>

        <h2 id="checking-interactions">Checking interactions</h2>

        <PhoneFold heading="h3" title="Who can check interactions?">
          <p>
            Pharmacists, doctors and nurses with professional access can check any medicines on Check.
            Anyone else with an account can record the medicines they take on My list, and MedGuard
            checks those against each other. Compare and the Medicines pages are open to everyone, and
            show what a medicine is, never how medicines interact.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="What do Critical, Caution and Not graded mean?">
          <p>
            Critical is DDInter’s Major level, and Caution is its Moderate or Minor level. Not graded
            means DDInter lists an interaction but gives it no severity grade. Each one is looked up in
            DDInter and passed on unchanged.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Does Compatible mean two medicines are safe together?">
          <p>
            No. It means DDInter records no interaction between them. That is a finding about published
            data, not a guarantee, and the healthcare professional still makes the decision.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="What do “Not in the reference data” and “Not checkable” mean?">
          <p>
            “Not in the reference data” means MedGuard does not know the name, so nothing was checked.
            “Not checkable” means DDInter holds nothing on these medicines, so no check was possible.
            Neither one says a combination is safe.
          </p>
        </PhoneFold>

        <h2 id="reference-chat">Reference chat</h2>

        <PhoneFold heading="h3" title="What is Reference chat?">
          <p>
            It is a chat for professional accounts, opened from the round button at the bottom right of
            any page. It answers from the same lookups as the rest of MedGuard: interactions, brands,
            forms and strengths, drug classes, the formulary and registrations. An answer with no lookup
            behind it is marked as unverified.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Why won’t it tell me which medicine is good for a fever?">
          <p>
            MedGuard does not record what medicines are used for, and it does not choose between them.
            A drug class or body system says where a medicine acts, not what it is for, so any answer
            would be a guess rather than a lookup. Name a medicine, drug class or body system and it can
            look that up. For which medicine suits you, ask your pharmacist or doctor.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="Does it keep my questions?">
          <p>
            MedGuard keeps a count of the questions asked each day and nothing about what was asked. The
            conversation stays on your screen until you clear it, close or reload the tab, or sign out.
            Each question is sent to Google’s Gemini model to be answered, and a follow-up also sends up
            to three earlier questions and answers, so leave out anyone’s name.
          </p>
        </PhoneFold>

        <h2 id="your-account">Your account</h2>

        <PhoneFold heading="h3" title="How do I get professional access?">
          <p>
            Create an account with an email address and password, since a Google sign-in cannot hold
            professional access. Then apply from your <RouterLink to="/account">Account</RouterLink> page
            with your profession and PRC licence number. The licence is checked by hand, so this is not
            instant.
          </p>
        </PhoneFold>

        <PhoneFold heading="h3" title="What does MedGuard keep about me?">
          <p>
            Your email address, whether your account has professional access, and any medicines you
            record on My list. You can delete your account and data from your Account page.
            <RouterLink to="/privacy">Privacy</RouterLink> has the details.
          </p>
        </PhoneFold>
      </div>
    </div>
  </div>
</template>

<script setup>
import PageHeader from '@/components/PageHeader.vue'
import PhoneFold from '@/components/PhoneFold.vue'
</script>

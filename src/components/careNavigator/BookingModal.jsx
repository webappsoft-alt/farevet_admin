import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Select, Steps, message } from "antd";
import { Building2, CalendarCheck, MapPin, Phone, Search } from "lucide-react";
import {
  BOOKING_STATUSES,
  createBooking,
  getClinicServices,
  getMemberPets,
  searchClinics,
  to12Hour,
  useCareNavigatorStore,
} from "../../api/careNavigatorApi";
import { money } from "../../lib/careNavigator";

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const EMPTY = { date: "", time: "", petId: "", serviceId: "", customService: "", customPrice: "", note: "", status: "processing" };

/** Service <select> value for a service the clinic doesn't list ("Other" → typed name). */
const OTHER_SERVICE = "other";

/**
 * "Create booking / Send booking confirmation".
 * Reuses the existing booking system: clinics from `businesses`, services from
 * `services`, the booking itself is an `orders` row (see createBooking).
 *
 *  - From a chat (`chat` given): member + pet are pre-filled and the confirmation
 *    is posted into that chat thread.
 *  - From Appointments ("Add appointment"): pick the member from Ask FareVet chats.
 */
export default function BookingModal(props) {
  // Mounted only while open, so the navigator store (and its polling) isn't
  // started by pages that merely include the modal (e.g. Appointments).
  return props.open ? <BookingModalBody {...props} /> : null;
}

function BookingModalBody({ open, onClose, chat = null, onBooked }) {
  const { chats } = useCareNavigatorStore();
  const [step, setStep] = useState(0);
  const [memberChatId, setMemberChatId] = useState("");
  const [query, setQuery] = useState("");
  const [clinics, setClinics] = useState([]);
  const [searching, setSearching] = useState(false);
  const [clinic, setClinic] = useState(null);
  const [services, setServices] = useState([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [pets, setPets] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [member, setMember] = useState({ name: "", email: "", phone: "", address: "" });
  const [saving, setSaving] = useState(false);
  const searchSeq = useRef(0);

  const sourceChat = chat || chats.find((c) => c.id === memberChatId) || null;

  // Fresh form each time it opens.
  useEffect(() => {
    if (!open) return;
    setStep(0);
    setMemberChatId(chat?.id || "");
    setQuery("");
    setClinics([]);
    setClinic(null);
    setServices([]);
    setForm(EMPTY);
  }, [open, chat?.id]);

  // Member + pet pre-fill from the chat / member record.
  useEffect(() => {
    if (!open || !sourceChat) return;
    setMember({
      name: sourceChat.name || "",
      email: sourceChat.email || "",
      phone: sourceChat.phone || "",
      address: sourceChat.zip || "",
    });
    setForm((f) => ({ ...f, petId: sourceChat.pet?.id ? String(sourceChat.pet.id) : f.petId }));
    let alive = true;
    getMemberPets(sourceChat.userId).then((list) => {
      if (!alive) return;
      const chatPet = sourceChat.pet?.id ? [{ id: String(sourceChat.pet.id), name: sourceChat.pet.name || "Pet", species: sourceChat.pet.species || "" }] : [];
      const merged = [...chatPet, ...list.filter((p) => !chatPet.some((c) => c.id === p.id))];
      setPets(merged);
    });
    return () => {
      alive = false;
    };
  }, [open, sourceChat?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Debounced clinic search.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setClinics([]);
      return undefined;
    }
    const seq = ++searchSeq.current;
    setSearching(true);
    const t = setTimeout(async () => {
      const list = await searchClinics(q).catch(() => []);
      if (seq !== searchSeq.current) return;
      setClinics(list);
      setSearching(false);
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  const pickClinic = async (c) => {
    setClinic(c);
    setForm((f) => ({ ...f, serviceId: "" }));
    setLoadingServices(true);
    const list = await getClinicServices(c.id).catch(() => []);
    setServices(list);
    setLoadingServices(false);
    setStep(1);
  };

  const pet = pets.find((p) => p.id === form.petId) || null;
  const isOther = form.serviceId === OTHER_SERVICE;
  const customPrice = String(form.customPrice || "").replace(/[$,\s]/g, "");
  const customPriceValid = customPrice === "" || (/^\d+(\.\d{1,2})?$/.test(customPrice) && Number(customPrice) >= 0);
  // "Other": the typed service name (never the literal "other") and optional price.
  const service = isOther
    ? form.customService.trim()
      ? { id: "", name: form.customService.trim(), amount: customPriceValid && customPrice ? Number(customPrice) : 0, petType: "", custom: true }
      : null
    : services.find((s) => s.id === form.serviceId) || null;
  // Services listed for another species are hidden once a pet is chosen.
  const petServices = useMemo(() => {
    const species = String(pet?.species || "").toLowerCase();
    if (!species) return services;
    const match = services.filter((s) => !s.petType || s.petType.toLowerCase() === species);
    return match.length ? match : services;
  }, [services, pet?.species]);

  const memberOptions = useMemo(
    () =>
      chats
        .filter((c) => c.userId && c.userId !== "0")
        .map((c) => ({ value: c.id, label: `${c.name}${c.email ? ` · ${c.email}` : ""} (${c.id})` })),
    [chats],
  );

  const detailsError = !sourceChat
    ? "Choose the member."
    : isOther && !form.customService.trim()
      ? "Enter the custom service name."
      : isOther && !customPriceValid
        ? "Enter a valid price (e.g. 120 or 120.50), or leave it empty."
        : !service
      ? "Choose a service."
      : !form.date
        ? "Choose a date."
        : form.date < todayIso()
          ? "The date is in the past."
          : !form.time
            ? "Choose a time."
            : !member.name.trim()
              ? "Member name is required."
              : "";

  const submit = async () => {
    if (detailsError || !clinic) return;
    setSaving(true);
    const res = await createBooking({
      member: { userId: sourceChat.userId, ...member },
      clinic,
      service,
      pet,
      date: form.date,
      time: form.time,
      note: form.note.trim(),
      status: form.status,
      chatId: sourceChat.id,
    });
    setSaving(false);
    if (!res?.result) {
      message.error(res?.message || "Booking could not be created. Please try again.");
      return;
    }
    message.success(
      `Booking ${res.orderNo ? `#${res.orderNo} ` : ""}created${sourceChat ? " and confirmation sent in the chat" : ""}${
        res.memberEmailSent === true ? " · confirmation email sent to the member" : res.memberEmailSent === false ? " · member email could not be sent" : ""
      }.`,
    );
    onBooked?.(res);
    onClose?.();
  };

  const statusInfo = BOOKING_STATUSES.find((s) => s.value === form.status);

  return (
    <Modal
      open={open}
      onCancel={saving ? undefined : onClose}
      footer={null}
      width={640}
      centered
      destroyOnClose
      maskClosable={!saving}
      wrapClassName="cn-modal-wrap"
      title={
        <span className="cn-booking-title">
          <CalendarCheck size={18} aria-hidden /> {chat ? "Create booking & send confirmation" : "Add appointment"}
        </span>
      }
    >
      <div className="cn cn-booking">
        <Steps
          size="small"
          current={step}
          items={[{ title: "Clinic" }, { title: "Appointment" }, { title: "Confirm" }]}
          style={{ marginBottom: 16 }}
        />

        {!chat ? (
          <label className="cn-field">
            <span>Member</span>
            <Select
              showSearch
              placeholder="Search Ask FareVet members…"
              value={memberChatId || undefined}
              onChange={setMemberChatId}
              options={memberOptions}
              optionFilterProp="label"
              style={{ width: "100%" }}
              notFoundContent="No Ask FareVet members found"
            />
          </label>
        ) : (
          <div className="cn-booking-member">
            Booking for <strong>{chat.name}</strong>
            {chat.email ? <span> · {chat.email}</span> : null} · {chat.id}
          </div>
        )}

        {step === 0 ? (
          <>
            <label className="cn-field">
              <span>Search veterinary clinic</span>
              <div className="cn-booking-search">
                <Search size={15} aria-hidden />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Clinic name, city or ZIP (min. 2 characters)"
                  aria-label="Search veterinary clinic"
                />
              </div>
            </label>
            <div className="cn-booking-results" aria-busy={searching}>
              {searching ? <div className="cn-booking-empty">Searching clinics…</div> : null}
              {!searching && query.trim().length >= 2 && !clinics.length ? (
                <div className="cn-booking-empty">No clinics match “{query.trim()}”.</div>
              ) : null}
              {!searching &&
                clinics.map((c) => (
                  <button type="button" key={c.id} className="cn-booking-clinic" onClick={() => pickClinic(c)}>
                    <Building2 size={18} aria-hidden />
                    <div>
                      <strong>{c.name}</strong>
                      {c.address ? (
                        <small>
                          <MapPin size={11} aria-hidden /> {c.address}
                        </small>
                      ) : null}
                      {c.phone ? (
                        <small>
                          <Phone size={11} aria-hidden /> {c.phone}
                        </small>
                      ) : null}
                    </div>
                    {c.managed ? <span className="cn-booking-tag">Clinic managed</span> : null}
                  </button>
                ))}
            </div>
          </>
        ) : null}

        {step >= 1 && clinic ? (
          <div className="cn-booking-selected">
            <Building2 size={16} aria-hidden />
            <div>
              <strong>{clinic.name}</strong>
              <small>{clinic.address}</small>
            </div>
            <button type="button" className="cn-btn subtle" onClick={() => setStep(0)} disabled={saving}>
              Change
            </button>
          </div>
        ) : null}

        {step === 1 ? (
          <>
            <div className="cn-booking-grid">
              <label className="cn-field">
                <span>Pet</span>
                <select value={form.petId} onChange={(e) => setForm({ ...form, petId: e.target.value })}>
                  <option value="">Select pet</option>
                  {pets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.species ? ` (${p.species})` : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="cn-field">
                <span>Service</span>
                <select
                  value={form.serviceId}
                  onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
                  disabled={loadingServices}
                >
                  <option value="">{loadingServices ? "Loading services…" : "Select service"}</option>
                  {petServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.petType ? ` · ${s.petType}` : ""}
                      {s.amount ? ` · ${money(s.amount, { cents: true })}` : ""}
                    </option>
                  ))}
                  <option value={OTHER_SERVICE}>Other</option>
                </select>
              </label>
              {isOther ? (
                <>
                  <label className="cn-field">
                    <span>
                      Custom service name <span style={{ color: "#d4380d" }}>*</span>
                    </span>
                    <input
                      autoFocus
                      required
                      maxLength={150}
                      value={form.customService}
                      onChange={(e) => setForm({ ...form, customService: e.target.value })}
                      placeholder="Enter the service booked for the member"
                      aria-label="Custom service name"
                    />
                  </label>
                  <label className="cn-field">
                    <span>Price (optional)</span>
                    <input
                      inputMode="decimal"
                      maxLength={12}
                      value={form.customPrice}
                      onChange={(e) => setForm({ ...form, customPrice: e.target.value })}
                      placeholder="e.g. 120.00"
                      aria-label="Price"
                      aria-invalid={!customPriceValid}
                    />
                  </label>
                </>
              ) : null}
              <label className="cn-field">
                <span>Date</span>
                <input type="date" min={todayIso()} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label className="cn-field">
                <span>Time (clinic local)</span>
                <input type="time" step={900} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
              </label>
              <label className="cn-field">
                <span>Member name</span>
                <input value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} />
              </label>
              <label className="cn-field">
                <span>Member phone</span>
                <input value={member.phone} onChange={(e) => setMember({ ...member, phone: e.target.value })} />
              </label>
              <label className="cn-field">
                <span>Member email</span>
                <input type="email" value={member.email} onChange={(e) => setMember({ ...member, email: e.target.value })} />
              </label>
              <label className="cn-field">
                <span>Member address / ZIP</span>
                <input value={member.address} onChange={(e) => setMember({ ...member, address: e.target.value })} />
              </label>
            </div>
            {!loadingServices && !services.length ? (
              <p className="cn-booking-warn">
                This clinic has no services listed in FareVet. Choose “Other” to type the service you booked for the member.
              </p>
            ) : null}
            <label className="cn-field">
              <span>Notes for the clinic / member (optional)</span>
              <textarea rows={3} maxLength={600} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            <label className="cn-field">
              <span>Booking status</span>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                {BOOKING_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
              <small className="cn-booking-help">{statusInfo?.help}</small>
            </label>
            <div className="cn-booking-actions">
              <button type="button" className="cn-btn outline" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="cn-btn primary" disabled={Boolean(detailsError)} onClick={() => setStep(2)} title={detailsError}>
                Review booking
              </button>
            </div>
            {detailsError ? <small className="cn-booking-help">{detailsError}</small> : null}
          </>
        ) : null}

        {step === 2 && clinic && service ? (
          <>
            <dl className="cn-booking-review">
              <dt>Member</dt>
              <dd>
                {member.name}
                {member.email ? ` · ${member.email}` : ""}
              </dd>
              <dt>Pet</dt>
              <dd>{pet ? `${pet.name}${pet.species ? ` (${pet.species})` : ""}` : "Not specified"}</dd>
              <dt>Clinic</dt>
              <dd>
                {clinic.name}
                <br />
                <small>{clinic.address}</small>
              </dd>
              <dt>Service</dt>
              <dd>
                {service.name}
                {service.amount ? ` · ${money(service.amount, { cents: true })}` : ""}
                {service.custom ? <small> · Other (not a listed FareVet service)</small> : null}
              </dd>
              <dt>When</dt>
              <dd>
                {new Date(`${form.date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })} at{" "}
                {to12Hour(form.time)}
              </dd>
              <dt>Status</dt>
              <dd>{statusInfo?.label}</dd>
              {form.note.trim() ? (
                <>
                  <dt>Notes</dt>
                  <dd>{form.note.trim()}</dd>
                </>
              ) : null}
            </dl>
            <p className="cn-booking-help">
              Creates the booking in Appointments (the member also sees it under Bookings on the website) and posts a confirmation
              card into chat {sourceChat?.id}.
            </p>
            <div className="cn-booking-actions">
              <button type="button" className="cn-btn outline" onClick={() => setStep(1)} disabled={saving}>
                Back
              </button>
              <button type="button" className="cn-btn primary" onClick={submit} disabled={saving}>
                {saving ? "Booking…" : "Create booking & send confirmation"}
              </button>
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}

const SUPABASE_URL = "https://yvmgmhtmlxymaezmhxlh.supabase.co";
        const SUPABASE_ANON_KEY = "sb_publishable_WbQpgb0yi3tGfqQKyeN4_Q_lam1uyqu";
        const YETKILI_SIFRESI = "drcoconutmerrychristmasisforyou";
        const supabaseConfigured = typeof window.supabase !== "undefined"
            && /^https?:\/\//.test(SUPABASE_URL)
            && !SUPABASE_ANON_KEY.includes("BURAYA_");
        const supabaseClient = supabaseConfigured
            ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
            : null;

        const applicationTypes = ["Oyuncu", "Whitelist", "Moderatör", "Yetkili", "Verifyed", "Security", "Atkif üye", "Terorist", "Obur üye", "Destek - Oyun içi", "Destek - Teknik/Discord"];
        let aktifKlasor = "Oyuncu";
        let supportMode = "user";
        let supportTickets = [];
        let activeSupportTicket = null;
        let activeTicketCode = "";
        let supportRefreshTimer = null;
        let supportReturnScreen = "WelcomeScreen";

        function gondermeDurumunuGuncelle() {
            const form = document.getElementById("rpForm");
            const rulesConfirmed = document.getElementById("confirmRules").checked;
            document.getElementById("submitButton").disabled = !form.checkValidity() || !rulesConfirmed;
        }

        const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[character]);

        function formAlanlariniGuncelle() {
            const type = document.getElementById("registrationType").value;
            const isStaff = type === "Moderatör" || type === "Yetkili";
            const isWhitelist = type === "Whitelist";
            document.getElementById("formType").value = type;
            document.getElementById("charName").required = true;
            document.getElementById("lblCharName").textContent = isStaff
                ? "Başvurmak istediğin görev / ilgi alanın"
                : "Karakter adı ve soyadı (IC)";
            document.getElementById("charName").placeholder = isStaff
                ? "Örnek: Oyun moderatörlüğü"
                : "Örnek: Deniz Yılmaz";
            document.getElementById("moderatorFields").classList.toggle("hidden", !isStaff);
            document.getElementById("moderatorScenarioField").classList.toggle("hidden", !isStaff);
            document.getElementById("moderationExperience").required = isStaff;
            document.getElementById("moderatorScenario").required = isStaff;
            document.getElementById("moderationExperience").previousElementSibling.textContent = type === "Yetkili"
                ? "Daha önce yetkili veya ekip üyesi olarak çalıştın mı? Deneyimini anlat"
                : "Daha önce moderatörlük yaptın mı? yaptıysan deneyimini anlat.";
            document.getElementById("moderationExperience").placeholder = type === "Yetkili"
                ? "Deneyimin yoksa yetkili ekibine neden katılmak istediğini yaz"
                : "Deneyimin yoksa moderatörlüğe neden başvurmak istediğini yaz";
            document.getElementById("moderatorScenarioField").querySelector("label").textContent = type === "Yetkili"
                ? "Bir ekip üyesiyle anlaşmazlık yaşarsan nasıl çözersin?"
                : "Bir kural ihlali bildirimi geldiğinde nasıl incelersin?";
            document.querySelector('label[for="experience"]').textContent = isStaff
                ? "Deneyimin ve bu görev için başvurma nedenin"
                : "Roleplay deneyimin ve bu sunucuya katılma nedenin";
            document.getElementById("experience").placeholder = isStaff
                ? "İlgili deneyiminden güçlü yönlerinden ve ekibe nasıl katkı sağlayacağından bahset"
                : "Daha önce oynadığın sunuculardan sevdiğin rol türlerinden ve burada yapmak istediklerinden bahset";
            document.getElementById("whitelistFields").classList.toggle("hidden", !isWhitelist);
            document.getElementById("whitelistGoalsField").classList.toggle("hidden", !isWhitelist);
            document.getElementById("characterStory").required = isWhitelist;
            document.getElementById("characterGoals").required = isWhitelist;
            gondermeDurumunuGuncelle();
        }

        function ekranDegistir(id) {
            if (id !== "supportScreen") supportReturnScreen = id;
            ["WelcomeScreen", "formScreen", "supportScreen", "adminPanelScreen"].forEach((screen) => {
                document.getElementById(screen).classList.toggle("hidden", id !== screen);
            });
            window.scrollTo(0, 0);
        }

        function loginPopoverGoster(goster) {
            document.getElementById("loginPopover").classList.toggle("hidden", !goster);
            document.getElementById("loginToggle").setAttribute("aria-expanded", String(goster));
        }

        async function yetkiliGirisi(event) {
            event.preventDefault();
            const password = document.getElementById("adminPassword").value;
            if (password !== YETKILI_SIFRESI) {
                alert("Yönetici şifresi hatalı.");
                return;
            }

            localStorage.setItem("rp_role", "admin");
            loginPopoverGoster(false);
            ekranDegistir("adminPanelScreen");
            await verileriYenile();
        }

        function cikisYap() {
            localStorage.removeItem("rp_role");
            ekranDegistir("formScreen");
            loginPopoverGoster(false);
        }

        async function basvuruGonder(event) {
            event.preventDefault();
            if (!document.getElementById("rpForm").reportValidity()) return;

            if (!supabaseConfigured) {
                alert("Başvuruları kaydetmek için dosyadaki Supabase URL ve anon key alanlarını yapılandırın.");
                return;
            }

            const type = document.getElementById("registrationType").value;
            const isStaff = type === "Moderatör" || type === "Yetkili";
            const isWhitelist = type === "Whitelist";
            const answers = [
                `Deneyim ve motivasyon:\n${document.getElementById("experience").value.trim()}`,
                `Ek bilgiler:\n${document.getElementById("strengths").value.trim() || "Belirtilmedi"}`,
                `Haftalık aktiflik:\n${document.getElementById("availability").value}`,
                `Çevrimiçi olduğu zamanlar:\n${document.getElementById("playTime").value.trim() || "Belirtilmedi"}`,
                `Anlaşmazlık yaklaşımı:\n${document.getElementById("scenario").value.trim()}`
            ];

            if (isStaff) {
                answers.push(
                    `Ekip deneyimi ve motivasyon:\n${document.getElementById("moderationExperience").value.trim()}`,
                    `Durum değerlendirme yaklaşımı:\n${document.getElementById("moderatorScenario").value.trim()}`
                );
            }
            if (isWhitelist) {
                answers.push(
                    `Karakter geçmişi:\n${document.getElementById("characterStory").value.trim()}`,
                    `Karakter hedefleri:\n${document.getElementById("characterGoals").value.trim()}`
                );
            }

            const application = {
                discord_adi: document.getElementById("discordName").value.trim(),
                yas: Number(document.getElementById("age").value),
                karakter_adi: document.getElementById("charName").value.trim(),
                deneyim: answers.join("\n\n"),
                form_turu: type
            };

            const submitButton = document.getElementById("submitButton");
            submitButton.disabled = true;
            try {
                const { error } = await supabaseClient.from("basvurular").insert([application]);
                if (error) throw error;
                alert("Başvurun başarıyla gönderildi. İnceleme tamamlandığında sana ulaşacağız.");
                document.getElementById("rpForm").reset();
                formAlanlariniGuncelle();
            } catch (error) {
                alert("Başvuru gönderilemedi: " + error.message);
            } finally {
                gondermeDurumunuGuncelle();
            }
        }

        async function supportApiRequest(path, method = "GET", body) {
            const options = {
                method,
                credentials: "same-origin",
                headers: {}
            };
            if (body !== undefined) {
                options.headers["Content-Type"] = "application/json";
                options.body = JSON.stringify(body);
            }

            const response = await fetch(path, options);
            const responseText = await response.text();
            let result = {};
            if (responseText) {
                try {
                    result = JSON.parse(responseText);
                } catch {
                    result = { error: responseText };
                }
            }
            if (!response.ok) {
                const error = new Error(result.error || `İstek başarısız oldu (${response.status}).`);
                error.status = response.status;
                throw error;
            }
            return result;
        }

        function supportNoticeShow(message) {
            const notice = document.getElementById("supportNotice");
            notice.textContent = message;
            notice.classList.toggle("hidden", !message);
        }

        function supportStatusLabel(status) {
            return {
                open: "Moderatör yanıtı bekleniyor",
                waiting_user: "Kullanıcı yanıtı bekleniyor",
                closed: "Kapatıldı"
            }[status] || "Açık";
        }

        function supportCategoryLabel(category) {
            return category === "gameplay" ? "Oyun içi destek" : "Teknik / Discord desteği";
        }

        function supportRenderModeratorTicketList() {
            const list = document.getElementById("supportTicketList");
            if (!supportTickets.length) {
                list.innerHTML = '<p class="support-empty-state">Henüz açılmış ticket yok.</p>';
                return;
            }

            list.innerHTML = supportTickets.map((ticket) => `
                <button class="support-ticket-item ${activeSupportTicket?.id === ticket.id ? "active" : ""}" type="button" data-ticket-id="${escapeHtml(ticket.id)}">
                    <span class="support-ticket-item-top">
                        <strong>${escapeHtml(ticket.subject)}</strong>
                        <span class="ticket-status status-${escapeHtml(ticket.status)}">${escapeHtml(supportStatusLabel(ticket.status))}</span>
                    </span>
                    <span class="support-ticket-item-meta">${escapeHtml(supportCategoryLabel(ticket.category))} · ${escapeHtml(new Date(ticket.created_at).toLocaleDateString("tr-TR"))}</span>
                </button>
            `).join("");

            list.querySelectorAll("[data-ticket-id]").forEach((button) => {
                button.addEventListener("click", () => supportOpenModeratorTicket(button.dataset.ticketId));
            });
        }

        function supportRenderMessages(ticket, messages, mode) {
            const target = document.getElementById(mode === "moderator" ? "moderatorTicketMessages" : "userTicketMessages");
            const initialMessage = {
                sender_role: "user",
                body: ticket.initial_message,
                created_at: ticket.created_at
            };
            target.innerHTML = [initialMessage, ...messages].map((message) => {
                const isOwnMessage = mode === "moderator"
                    ? message.sender_role === "moderator"
                    : message.sender_role === "user";
                const sender = mode === "moderator"
                    ? (isOwnMessage ? "Moderatör" : "Kullanıcı")
                    : (isOwnMessage ? "Sen" : "Moderatör");
                const date = new Date(message.created_at).toLocaleString("tr-TR", {
                    dateStyle: "short",
                    timeStyle: "short"
                });
                return `<article class="ticket-message ${isOwnMessage ? "own" : ""}">
                    <div class="ticket-message-meta"><strong>${sender}</strong><time>${escapeHtml(date)}</time></div>
                    <p>${escapeHtml(message.body)}</p>
                </article>`;
            }).join("");
            target.scrollTop = target.scrollHeight;
        }

        function supportShowThread(ticket, messages, mode) {
            activeSupportTicket = ticket;
            supportMode = mode;
            const isModerator = mode === "moderator";
            const threadId = isModerator ? "moderatorTicketThread" : "userTicketThread";
            const prefix = isModerator ? "moderator" : "user";
            document.getElementById("userTicketThread").classList.toggle("hidden", isModerator);
            document.getElementById("moderatorTicketThread").classList.toggle("hidden", !isModerator);
            document.getElementById(`${prefix}ConversationCategory`).textContent = supportCategoryLabel(ticket.category);
            document.getElementById(`${prefix}ConversationSubject`).textContent = ticket.subject;
            const status = document.getElementById(`${prefix}ConversationStatus`);
            status.textContent = supportStatusLabel(ticket.status);
            status.className = `ticket-status status-${ticket.status}`;

            if (isModerator) {
                const closed = ticket.status === "closed";
                const toggleButton = document.getElementById("toggleTicketStatus");
                toggleButton.classList.remove("hidden");
                toggleButton.textContent = closed ? "Ticket’ı yeniden aç" : "Kapat ve sohbeti sil";
                document.getElementById("deleteTicket").classList.remove("hidden");
                document.getElementById("moderatorTicketReplyForm").classList.toggle("hidden", closed);
            } else {
                document.getElementById("userTicketReplyForm").classList.toggle("hidden", ticket.status === "closed");
            }
            document.getElementById(threadId).classList.remove("hidden");
            supportRenderMessages(ticket, messages, mode);
            if (isModerator) supportRenderModeratorTicketList();
        }

        async function supportOpenUserTicket(ticketCode) {
            const result = await supportApiRequest("/api/support/tickets/access", "POST", { ticketCode });
            activeTicketCode = ticketCode;
            document.getElementById("ticketCodeCard").classList.add("hidden");
            supportShowThread(result.ticket, result.messages, "user");
            supportStartPolling();
        }

        async function supportLoadModeratorTickets() {
            const result = await supportApiRequest("/api/mod/support/tickets");
            supportTickets = result.tickets || [];
            if (activeSupportTicket) {
                activeSupportTicket = supportTickets.find((ticket) => ticket.id === activeSupportTicket.id) || null;
                if (activeSupportTicket) {
                    const status = document.getElementById("moderatorConversationStatus");
                    status.textContent = supportStatusLabel(activeSupportTicket.status);
                    status.className = `ticket-status status-${activeSupportTicket.status}`;
                } else {
                    document.getElementById("moderatorTicketThread").classList.add("hidden");
                }
            }
            supportRenderModeratorTicketList();
        }

        async function supportOpenModeratorTicket(ticketId) {
            const result = await supportApiRequest(`/api/mod/support/tickets/${encodeURIComponent(ticketId)}/messages`);
            supportShowThread(result.ticket, result.messages, "moderator");
        }

        async function supportCreateTicket(event) {
            event.preventDefault();
            const form = document.getElementById("supportForm");
            if (!form.reportValidity()) return;

            const submitButton = document.getElementById("supportSubmitButton");
            submitButton.disabled = true;
            supportNoticeShow("");
            try {
                const result = await supportApiRequest("/api/support/tickets", "POST", {
                    category: document.getElementById("supportType").value,
                    subject: document.getElementById("supportSubject").value.trim(),
                    initialMessage: document.getElementById("supportMessage").value.trim()
                });
                form.reset();
                activeTicketCode = result.ticketCode;
                document.getElementById("createdTicketCode").textContent = result.ticketCode;
                document.getElementById("ticketCodeCard").classList.remove("hidden");
                supportShowThread(result.ticket, [], "user");
                supportStartPolling();
            } catch (error) {
                supportNoticeShow("Ticket oluşturulamadı: " + error.message);
            } finally {
                submitButton.disabled = false;
            }
        }

        async function supportAccessTicket(event) {
            event.preventDefault();
            const form = document.getElementById("ticketAccessForm");
            if (!form.reportValidity()) return;

            const button = document.getElementById("ticketAccessButton");
            button.disabled = true;
            supportNoticeShow("");
            try {
                const code = document.getElementById("ticketAccessCode").value.trim().toLowerCase();
                await supportOpenUserTicket(code);
                form.reset();
            } catch (error) {
                supportNoticeShow("Ticket açılamadı: " + error.message);
            } finally {
                button.disabled = false;
            }
        }

        async function supportModeratorLogin(event) {
            event.preventDefault();
            const form = document.getElementById("moderatorLoginForm");
            if (!form.reportValidity()) return;

            const button = document.getElementById("moderatorLoginButton");
            const notice = document.getElementById("moderatorLoginNotice");
            button.disabled = true;
            notice.textContent = "";
            notice.classList.add("hidden");
            try {
                await supportApiRequest("/api/mod/support/login", "POST", {
                    password: document.getElementById("moderatorPassword").value
                });
                form.reset();
                loginPopoverGoster(false);
                ekranDegistir("supportScreen");
                supportNoticeShow("");
                supportMode = "moderator";
                activeTicketCode = "";
                activeSupportTicket = null;
                document.getElementById("userTicketThread").classList.add("hidden");
                document.getElementById("supportEntryArea").classList.add("hidden");
                document.getElementById("moderatorWorkspace").classList.remove("hidden");
                await supportLoadModeratorTickets();
                supportStartPolling();
            } catch (error) {
                notice.textContent = "Giriş başarısız: " + error.message;
                notice.classList.remove("hidden");
            } finally {
                button.disabled = false;
            }
        }

        async function supportModeratorLogout() {
            try {
                await supportApiRequest("/api/mod/support/logout", "POST", {});
            } catch (error) {
                supportNoticeShow("Çıkış yapılamadı: " + error.message);
                return;
            }
            window.clearInterval(supportRefreshTimer);
            supportRefreshTimer = null;
            supportMode = "user";
            activeTicketCode = "";
            activeSupportTicket = null;
            supportTickets = [];
            document.getElementById("moderatorTicketThread").classList.add("hidden");
            document.getElementById("moderatorWorkspace").classList.add("hidden");
            document.getElementById("supportEntryArea").classList.remove("hidden");
            supportNoticeShow("");
        }

        async function supportSendReply(event) {
            event.preventDefault();
            const form = event.currentTarget;
            if (!form.reportValidity() || !activeSupportTicket) return;

            const mode = form.dataset.mode;
            const isModerator = mode === "moderator";
            const inputId = isModerator ? "moderatorTicketReply" : "userTicketReply";
            const buttonId = isModerator ? "moderatorTicketReplyButton" : "userTicketReplyButton";
            const button = document.getElementById(buttonId);
            button.disabled = true;
            supportNoticeShow("");
            try {
                const message = document.getElementById(inputId).value.trim();
                if (isModerator) {
                    await supportApiRequest(
                        `/api/mod/support/tickets/${encodeURIComponent(activeSupportTicket.id)}/messages`,
                        "POST",
                        { message }
                    );
                    await supportOpenModeratorTicket(activeSupportTicket.id);
                    await supportLoadModeratorTickets();
                } else {
                    await supportApiRequest("/api/support/tickets/messages", "POST", {
                        ticketCode: activeTicketCode,
                        message
                    });
                    await supportOpenUserTicket(activeTicketCode);
                }
                form.reset();
            } catch (error) {
                supportNoticeShow("Mesaj gönderilemedi: " + error.message);
            } finally {
                button.disabled = false;
            }
        }

        async function supportToggleTicketStatus() {
            if (!activeSupportTicket) return;
            const button = document.getElementById("toggleTicketStatus");
            const isReopening = activeSupportTicket.status === "closed";
            if (!isReopening && !window.confirm("Ticket kapatılacak ve ilk mesaj dahil tüm sohbet kalıcı olarak silinecek. Devam edilsin mi?")) return;
            const ticketId = activeSupportTicket.id;
            const nextStatus = isReopening ? "open" : "closed";
            button.disabled = true;
            try {
                await supportApiRequest(
                    `/api/mod/support/tickets/${encodeURIComponent(ticketId)}/status`,
                    "PATCH",
                    { status: nextStatus }
                );
                if (isReopening) {
                    await supportOpenModeratorTicket(ticketId);
                } else {
                    activeSupportTicket = null;
                    document.getElementById("moderatorTicketThread").classList.add("hidden");
                }
                await supportLoadModeratorTickets();
                supportNoticeShow(isReopening ? "" : "Ticket kapatıldı ve sohbet kalıcı olarak silindi.");
            } catch (error) {
                supportNoticeShow("Ticket durumu güncellenemedi: " + error.message);
            } finally {
                button.disabled = false;
            }
        }

        async function supportDeleteTicket() {
            if (!activeSupportTicket) return;
            if (!window.confirm("Ticket ve ilk mesaj dahil tüm sohbet kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?")) return;

            const button = document.getElementById("deleteTicket");
            const ticketId = activeSupportTicket.id;
            button.disabled = true;
            try {
                await supportApiRequest(`/api/mod/support/tickets/${encodeURIComponent(ticketId)}`, "DELETE");
                activeSupportTicket = null;
                document.getElementById("moderatorTicketThread").classList.add("hidden");
                await supportLoadModeratorTickets();
                supportNoticeShow("Ticket ve sohbet kalıcı olarak silindi.");
            } catch (error) {
                supportNoticeShow("Sohbet silinemedi: " + error.message);
            } finally {
                button.disabled = false;
            }
        }

        function supportStartPolling() {
            window.clearInterval(supportRefreshTimer);
            supportRefreshTimer = window.setInterval(async () => {
                try {
                    if (supportMode === "moderator" && !document.getElementById("moderatorWorkspace").classList.contains("hidden")) {
                        await supportLoadModeratorTickets();
                        if (activeSupportTicket) await supportOpenModeratorTicket(activeSupportTicket.id);
                    } else if (activeTicketCode && !document.getElementById("userTicketThread").classList.contains("hidden")) {
                        await supportOpenUserTicket(activeTicketCode);
                    }
                } catch (error) {
                    if (supportMode !== "moderator" && activeTicketCode && error.status === 404) {
                        activeTicketCode = "";
                        window.clearInterval(supportRefreshTimer);
                        supportRefreshTimer = null;
                        document.getElementById("userTicketThread").classList.add("hidden");
                        document.getElementById("userTicketMessages").textContent = "";
                        supportNoticeShow("Ticket kapatıldı veya silindi. Sohbet artık kullanılamıyor.");
                    } else {
                        supportNoticeShow("Ticket yenilenemedi: " + error.message);
                    }
                }
            }, 5000);
        }

        async function supportCopyTicketCode() {
            const code = document.getElementById("createdTicketCode").textContent;
            try {
                await navigator.clipboard.writeText(code);
                supportNoticeShow("Ticket kodu panoya kopyalandı.");
            } catch (error) {
                supportNoticeShow("Kopyalama başarısız. Kodu seçip elle kopyala.");
            }
        }

        function klasorDegistir(tur) {
            aktifKlasor = tur;
            applicationTypes.forEach((type) => {
                const buttonId = {
                    Oyuncu: "folderOyuncu",
                    Whitelist: "folderWhitelist",
                    Moderatör: "folderMod",
                    Yetkili: "folderYetkili",
                    Verifyed: "folderVerifyed",
                    Security: "folderSecurity",
                    "Atkif üye": "folderAtkif",
                    Terorist: "folderTerorist",
                    "Obur üye": "folderObur",
                    "Destek - Oyun içi": "folderSupportGame",
                    "Destek - Teknik/Discord": "folderSupportTech"
                }[type];
                document.getElementById(buttonId).classList.toggle("active", tur === type);
            });
            document.getElementById("thDinamik").textContent = tur === "Oyuncu" || tur === "Whitelist"
                ? "Karakter adı"
                : tur.startsWith("Destek - ")
                    ? "Konu"
                    : "Başvuru alanı";
            verileriYenile();
        }

        async function verileriYenile() {
            const tbody = document.getElementById("basvuruListesi");
            const connectionNotice = document.getElementById("adminConnectionNotice");
            if (!supabaseConfigured) {
                connectionNotice.textContent = "Başvuruları görüntülemek için script bölümündeki SUPABASE_URL ve SUPABASE_ANON_KEY değerlerini Supabase projenizin bilgileriyle doldurun. Bu bilgiler ayarlanmadan gönderilen başvurular bu panelden okunamaz.";
                connectionNotice.classList.remove("hidden");
                tbody.innerHTML = '<tr><td colspan="5">Supabase bağlantısı yapılandırılmadı; başvurular yüklenemiyor.</td></tr>';
                return;
            }

            connectionNotice.classList.add("hidden");
            tbody.innerHTML = '<tr><td colspan="5">Başvurular yükleniyor...</td></tr>';
            try {
                const { data, error } = await supabaseClient
                    .from("basvurular")
                    .select("*")
                    .order("created_at", { ascending: false });
                if (error) throw error;

                const applications = data || [];
                document.getElementById("countOyuncu").textContent = applications.filter((item) => item.form_turu === "Oyuncu").length;
                document.getElementById("countWhitelist").textContent = applications.filter((item) => item.form_turu === "Whitelist").length;
                document.getElementById("countMod").textContent = applications.filter((item) => item.form_turu === "Moderatör").length;
                document.getElementById("countYetkili").textContent = applications.filter((item) => item.form_turu === "Yetkili").length;
                document.getElementById("countVerifyed").textContent = applications.filter((item) => item.form_turu === "Verifyed").length;
                document.getElementById("countSecurity").textContent = applications.filter((item) => item.form_turu === "Security").length;
                document.getElementById("countAtkif").textContent = applications.filter((item) => item.form_turu === "Atkif üye").length;
                document.getElementById("countTerorist").textContent = applications.filter((item) => item.form_turu === "Terorist").length;
                document.getElementById("countObur").textContent = applications.filter((item) => item.form_turu === "Obur üye").length;
                document.getElementById("countSupportGame").textContent = applications.filter((item) => item.form_turu === "Destek - Oyun içi").length;
                document.getElementById("countSupportTech").textContent = applications.filter((item) => item.form_turu === "Destek - Teknik/Discord").length;
                const filtered = applications.filter((item) => item.form_turu === aktifKlasor);

                if (filtered.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Bu klasörde henüz başvuru yok.</td></tr>';
                    return;
                }

                tbody.innerHTML = filtered.map((item) => {
                    const status = item.durum || "Beklemede";
                    const fieldValue = aktifKlasor === "Oyuncu" || aktifKlasor === "Whitelist"
                        ? item.karakter_adi
                        : item.karakter_adi || `${aktifKlasor} başvurusu`;
                    const statusOptions = ["Beklemede", "Onaylandı", "Reddedildi"];
                    const options = statusOptions.map((option) =>
                        `<option value="${option}" ${status === option ? "selected" : ""}>${option}</option>`
                    ).join("");
                    return `<tr>
                        <td>${escapeHtml(item.discord_adi)}</td>
                        <td>${escapeHtml(item.yas)}</td>
                        <td>${escapeHtml(fieldValue)}</td>
                        <td><span class="badge ${escapeHtml(status)}">${escapeHtml(status)}</span></td>
                        <td><select class="status-select" aria-label="Başvuru durumunu değiştir" onchange="durumGuncelle(${Number(item.id)}, this.value)">${options}</select></td>
                    </tr>
                    <tr class="details-row"><td colspan="5"><details><summary>Başvuru yanıtlarını görüntüle</summary>${escapeHtml(item.deneyim)}</details></td></tr>`;
                }).join("");
            } catch (error) {
                connectionNotice.textContent = "Başvurular alınamadı: " + error.message + " Supabase bağlantısını, basvurular tablosunu ve tablo izinlerini kontrol edin.";
                connectionNotice.classList.remove("hidden");
                tbody.innerHTML = '<tr><td colspan="5">Başvurular yüklenemedi. Ayrıntı için bağlantı uyarısına bakın.</td></tr>';
                console.error("Başvurular alınırken hata oluştu:", error);
            }
        }

        async function durumGuncelle(id, yeniDurum) {
            if (!id || !["Beklemede", "Onaylandı", "Reddedildi"].includes(yeniDurum)) return;
            const { error } = await supabaseClient.from("basvurular").update({ durum: yeniDurum }).eq("id", id);
            if (error) {
                alert("Başvuru durumu güncellenemedi: " + error.message);
                return;
            }
            await verileriYenile();
        }

        document.getElementById("registrationType").addEventListener("change", formAlanlariniGuncelle);
        document.getElementById("rpForm").addEventListener("submit", basvuruGonder);
        document.getElementById("rpForm").addEventListener("input", gondermeDurumunuGuncelle);
        document.getElementById("rpForm").addEventListener("change", gondermeDurumunuGuncelle);
        document.getElementById("supportForm").addEventListener("submit", supportCreateTicket);
        document.getElementById("ticketAccessForm").addEventListener("submit", supportAccessTicket);
        document.getElementById("moderatorLoginForm").addEventListener("submit", supportModeratorLogin);
        document.getElementById("userTicketReplyForm").addEventListener("submit", supportSendReply);
        document.getElementById("moderatorTicketReplyForm").addEventListener("submit", supportSendReply);
        document.getElementById("moderatorSignOut").addEventListener("click", supportModeratorLogout);
        document.getElementById("refreshSupportTickets").addEventListener("click", async () => {
            try {
                await supportLoadModeratorTickets();
                if (activeSupportTicket) await supportOpenModeratorTicket(activeSupportTicket.id);
            } catch (error) {
                supportNoticeShow("Ticket’lar yenilenemedi: " + error.message);
            }
        });
        document.getElementById("copyTicketCode").addEventListener("click", supportCopyTicketCode);
        document.getElementById("toggleTicketStatus").addEventListener("click", supportToggleTicketStatus);
        document.getElementById("deleteTicket").addEventListener("click", supportDeleteTicket);
        document.getElementById("adminLoginForm").addEventListener("submit", yetkiliGirisi);
        document.getElementById("loginToggle").addEventListener("click", () => {
            const isExpanded = document.getElementById("loginToggle").getAttribute("aria-expanded") === "true";
            loginPopoverGoster(!isExpanded);
        });
        document.addEventListener("click", (event) => {
            const loginArea = document.querySelector(".login-area");
            if (!loginArea.contains(event.target)) loginPopoverGoster(false);
        });

        formAlanlariniGuncelle();
        gondermeDurumunuGuncelle();
        if (localStorage.getItem("rp_role") === "admin") {
            ekranDegistir("adminPanelScreen");
            verileriYenile();
        }
        document.getElementById("goToForms").addEventListener("click", () => ekranDegistir("formScreen"));
        document.getElementById("goToSupport").addEventListener("click", () => {
            ekranDegistir("supportScreen");
            if (activeTicketCode || !document.getElementById("moderatorWorkspace").classList.contains("hidden")) supportStartPolling();
        });
        document.getElementById("openSupportQueue").addEventListener("click", () => {
            ekranDegistir("supportScreen");
            if (activeTicketCode || !document.getElementById("moderatorWorkspace").classList.contains("hidden")) supportStartPolling();
        });
        document.getElementById("backToWelcome").addEventListener("click", () => {
            window.clearInterval(supportRefreshTimer);
            supportRefreshTimer = null;
            window.history.replaceState(null, "", window.location.pathname);
            ekranDegistir(supportReturnScreen);
        });
        if (new URLSearchParams(window.location.search).get("support") === "1") ekranDegistir("supportScreen");

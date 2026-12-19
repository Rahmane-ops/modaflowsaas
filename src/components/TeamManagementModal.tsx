import React, { useState, useEffect, useRef } from 'react';
import { useStore } from '../context/StoreContext';
import { 
  ROLE_LABELS, 
  ROLE_PERMISSIONS, 
  PERMISSION_LABELS 
} from '../services/securityService';
import { UserRole, PermissionKey, StoreInvitation } from '../types';
import { ensureInvitationCodeLookupExists } from '../services/firestoreService';
import {
  buildInvitationLink,
  buildInvitationWhatsAppUrl,
} from '../utils/invitationUtils';
import { 
  X, 
  UserPlus, 
  Users, 
  Mail, 
  Check, 
  AlertTriangle, 
  Trash2, 
  Copy, 
  CheckCircle2, 
  Clock, 
  Ban, 
  RefreshCw,
  MessageCircle,
  Phone,
  ShieldCheck,
} from 'lucide-react';

interface TeamManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TeamManagementModal: React.FC<TeamManagementModalProps> = ({ isOpen, onClose }) => {
  const { 
    currentBoutique, 
    storeMembers, 
    invitations, 
    inviteEmployee, 
    updateMemberRoleAndPermissions, 
    toggleMemberStatus, 
    removeMember, 
    cancelInvitation,
    approveInvitation,
    rejectInvitation,
    hasPermission,
    currentUser,
    boutiques,
  } = useStore();

  const [activeTab, setActiveTab] = useState<'members' | 'invite' | 'invitations'>('members');
  
  // Invite form state
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('cashier');
  const [customPerms, setCustomPerms] = useState<PermissionKey[]>(ROLE_PERMISSIONS.cashier);
  const [inviteMsg, setInviteMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [createdInvitation, setCreatedInvitation] = useState<StoreInvitation | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processingInvId, setProcessingInvId] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Edit member modal/state
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<UserRole>('cashier');
  const [editPerms, setEditPerms] = useState<PermissionKey[]>([]);
  const [confirmRemoveMemberId, setConfirmRemoveMemberId] = useState<string | null>(null);
  const [teamFeedback, setTeamFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const backfilledIdsRef = useRef<Set<string>>(new Set());

  // Auto-réparation silencieuse : garantit que tout code 'pending' généré par la boutique
  // possède bien son index /invitation_codes/{code} dans Firestore (ex: anciennes invitations)
  useEffect(() => {
    if (!isOpen || !currentBoutique?.id) return;
    const pendingForStore = invitations.filter(
      (i) => i.storeId === currentBoutique.id && i.status === 'pending' && i.token
    );
    pendingForStore.forEach((inv) => {
      if (backfilledIdsRef.current.has(inv.id)) return;
      backfilledIdsRef.current.add(inv.id);
      ensureInvitationCodeLookupExists(inv).catch(() => {});
    });
  }, [isOpen, currentBoutique?.id, invitations]);

  if (!isOpen) return null;

  const cleanUserEmail = (currentUser.email || '').trim().toLowerCase();
  const activeMemberRecord = storeMembers.find(
    (m) =>
      m.storeId === currentBoutique.id &&
      (m.userId === currentUser.id ||
        (m.email && m.email.trim().toLowerCase() === cleanUserEmail))
  );
  const activeBoutiqueObj = boutiques.find((b) => b.id === currentBoutique.id) || currentBoutique;
  const isOwnerOfCurrentBoutique = Boolean(
    activeBoutiqueObj &&
      (activeBoutiqueObj.ownerId === currentUser.id ||
        (activeBoutiqueObj.ownerEmail &&
          cleanUserEmail &&
          activeBoutiqueObj.ownerEmail.trim().toLowerCase() === cleanUserEmail))
  );
  const effectiveRole: UserRole =
    currentUser.role === 'superadmin' || cleanUserEmail === 'abdourahmanebathily1@gmail.com'
      ? 'superadmin'
      : isOwnerOfCurrentBoutique
      ? 'owner'
      : activeMemberRecord
      ? activeMemberRecord.role
      : currentUser.role;

  const canManage = hasPermission('manage_employees') || hasPermission('members.invite');
  const canApproveRequests = ['superadmin', 'owner', 'admin'].includes(effectiveRole);
  const canEditRoles = hasPermission('edit_employee_roles');
  const canSuspend = hasPermission('suspend_member');

  const boutiqueMembers = storeMembers.filter((m) => m.storeId === currentBoutique.id);
  const boutiqueInvitations = invitations.filter((i) => i.storeId === currentBoutique.id);
  const statusOrder: Record<StoreInvitation['status'], number> = {
    awaiting_approval: 0,
    pending: 1,
    accepted: 2,
    rejected: 3,
    expired: 4,
  };
  const sortedBoutiqueInvitations = [...boutiqueInvitations].sort((a, b) => {
    const diff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
    if (diff !== 0) return diff;
    return (b.requestedAt || b.createdAt || '').localeCompare(a.requestedAt || a.createdAt || '');
  });
  const awaitingApprovalCount = boutiqueInvitations.filter(
    (i) => i.status === 'awaiting_approval'
  ).length;
  const pendingBoutiqueInvitations = boutiqueInvitations.filter(
    (i) => i.status === 'pending' || i.status === 'awaiting_approval'
  );

  const handleRoleSelectForInvite = (role: UserRole) => {
    setInviteRole(role);
    setCustomPerms(ROLE_PERMISSIONS[role] || []);
  };

  const toggleInvitePerm = (key: PermissionKey) => {
    setCustomPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteName.trim() || !invitePhone.trim()) {
      setInviteMsg({
        type: 'error',
        text: "Veuillez renseigner le nom complet et le numéro WhatsApp de l'employé.",
      });
      return;
    }
    setIsSubmitting(true);
    setInviteMsg(null);
    setCreatedInvitation(null);

    try {
      const res = await inviteEmployee({
        name: inviteName.trim(),
        phone: invitePhone.trim(),
        email: inviteEmail.trim() || undefined,
        role: inviteRole,
        permissions: customPerms,
      });

      if (res && res.id) {
        setCreatedInvitation(res);
        setInviteMsg({
          type: 'success',
          text: `Code unique généré pour ${res.name} ! Envoyez-le maintenant via WhatsApp.`,
        });
        setInviteEmail('');
        setInvitePhone('');
        setInviteName('');
      } else {
        setInviteMsg({ type: 'error', text: "Erreur lors de la création de l'invitation" });
      }
    } catch (err: any) {
      setInviteMsg({ type: 'error', text: err?.message || "Erreur lors de la création de l'invitation" });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApproveInvitation = async (invitationId: string) => {
    setTeamFeedback(null);
    setProcessingInvId(invitationId);
    try {
      await approveInvitation(invitationId);
      setTeamFeedback({
        type: 'success',
        text: "Invitation validée ! L'employé est désormais membre actif de la boutique.",
      });
    } catch (err: any) {
      setTeamFeedback({
        type: 'error',
        text: err?.message || "Impossible de valider cette invitation.",
      });
    } finally {
      setProcessingInvId(null);
    }
  };

  const handleRejectInvitation = async (invitationId: string) => {
    setTeamFeedback(null);
    setProcessingInvId(invitationId);
    try {
      await rejectInvitation(invitationId);
      setTeamFeedback({
        type: 'success',
        text: "Demande d'accès refusée.",
      });
    } catch (err: any) {
      setTeamFeedback({
        type: 'error',
        text: err?.message || "Impossible de refuser cette demande.",
      });
    } finally {
      setProcessingInvId(null);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleCopyLink = (token: string) => {
    const link = buildInvitationLink(token);
    navigator.clipboard?.writeText(link).catch(() => {});
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 3000);
  };

  const openEditMember = (member: any) => {
    setEditingMemberId(member.id);
    setEditRole(member.role);
    setEditPerms(member.customPermissions || ROLE_PERMISSIONS[member.role as UserRole] || []);
  };

  const saveEditMember = async () => {
    if (!editingMemberId) return;
    setTeamFeedback(null);
    try {
      await updateMemberRoleAndPermissions(editingMemberId, editRole, editPerms);
      setEditingMemberId(null);
      setTeamFeedback({ type: 'success', text: 'Rôle et permissions mis à jour.' });
    } catch (err: any) {
      setTeamFeedback({ type: 'error', text: err?.message || 'Impossible de mettre à jour ce membre.' });
    }
  };

  const handleToggleMemberStatus = async (memberId: string) => {
    setTeamFeedback(null);
    try {
      await toggleMemberStatus(memberId);
      setTeamFeedback({ type: 'success', text: 'Statut du membre mis à jour.' });
    } catch (err: any) {
      setTeamFeedback({ type: 'error', text: err?.message || 'Impossible de modifier le statut de ce membre.' });
    }
  };

  const handleConfirmRemoveMember = async (memberId: string) => {
    setTeamFeedback(null);
    try {
      await removeMember(memberId);
      setConfirmRemoveMemberId(null);
      setTeamFeedback({ type: 'success', text: 'Membre retiré de la boutique.' });
    } catch (err: any) {
      setTeamFeedback({ type: 'error', text: err?.message || 'Impossible de retirer ce membre.' });
    }
  };

  const handleCancelInvitation = async (invitationId: string) => {
    setTeamFeedback(null);
    try {
      await cancelInvitation(invitationId);
      setTeamFeedback({ type: 'success', text: 'Invitation annulée.' });
    } catch (err: any) {
      setTeamFeedback({ type: 'error', text: err?.message || "Impossible d'annuler cette invitation." });
    }
  };

  const toggleEditPerm = (key: PermissionKey) => {
    setEditPerms((prev) =>
      prev.includes(key) ? prev.filter((p) => p !== key) : [...prev, key]
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-neutral-200">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-neutral-100 bg-neutral-900 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-neutral-800 rounded-xl text-amber-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold">Équipe & Contrôle des Accès (RBAC)</h2>
                <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-neutral-800 text-neutral-300 border border-neutral-700">
                  {currentBoutique.name}
                </span>
              </div>
              <p className="text-xs text-neutral-400">
                Gestion des rôles, invitations d'employés et matrice des autorisations
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-neutral-200 bg-neutral-50 px-6 gap-2 pt-2">
          <button
            onClick={() => setActiveTab('members')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
              activeTab === 'members'
                ? 'border-neutral-900 text-neutral-900 bg-white rounded-t-lg'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Users className="w-4 h-4" />
            Membres de la boutique ({boutiqueMembers.length})
          </button>

          {canManage && (
            <button
              onClick={() => setActiveTab('invite')}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all ${
                activeTab === 'invite'
                  ? 'border-neutral-900 text-neutral-900 bg-white rounded-t-lg'
                  : 'border-transparent text-neutral-500 hover:text-neutral-900'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              Inviter un employé
            </button>
          )}

          <button
            onClick={() => setActiveTab('invitations')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all whitespace-nowrap ${
              activeTab === 'invitations'
                ? 'border-neutral-900 text-neutral-900 bg-white rounded-t-lg'
                : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`}
          >
            <Mail className="w-4 h-4" />
            <span>Invitations &amp; Demandes ({pendingBoutiqueInvitations.length})</span>
            {awaitingApprovalCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold tabular-nums">
                {awaitingApprovalCount} à valider
              </span>
            )}
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {teamFeedback && activeTab !== 'invite' && (
            <div
              className={`mb-4 p-3 text-xs rounded-xl flex items-center justify-between gap-2 border ${
                teamFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <div className="flex items-center gap-2">
                {teamFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                )}
                <span>{teamFeedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setTeamFeedback(null)}
                className="text-neutral-500 hover:text-neutral-900"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: MEMBERS */}
          {activeTab === 'members' && (
            <div className="space-y-4">
              {awaitingApprovalCount > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-amber-900">
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>{awaitingApprovalCount} demande{awaitingApprovalCount > 1 ? 's' : ''} d'accès</strong>{' '}
                      en attente de votre validation.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('invitations')}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer transition-colors"
                  >
                    Voir et valider
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between">
                <p className="text-xs text-neutral-500">
                  Chaque membre dispose de permissions strictes pour protéger les données de {currentBoutique.name}.
                </p>
                {canManage && (
                  <button
                    onClick={() => setActiveTab('invite')}
                    className="px-3 py-1.5 bg-neutral-900 text-white rounded-xl text-xs font-semibold hover:bg-neutral-800 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Nouvel employé
                  </button>
                )}
              </div>

              {boutiqueMembers.length === 0 ? (
                <div className="p-8 text-center bg-neutral-50 border border-dashed border-neutral-300 rounded-2xl">
                  <Users className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-neutral-700">Aucun membre enregistré pour cette boutique</p>
                  <p className="text-xs text-neutral-500 mt-1">Invitez un vendeur, gérant ou comptable pour cette boutique uniquement.</p>
                </div>
              ) : (
              <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-2xl overflow-hidden bg-white">
                {boutiqueMembers.map((member) => {
                  const roleCfg = ROLE_LABELS[member.role] || {
                    badge: member.role,
                    color: 'bg-neutral-100 text-neutral-800',
                  };
                  const isCurrent = member.userId === currentUser.id;
                  const isConfirmingRemove = confirmRemoveMemberId === member.id;

                  return (
                    <div key={member.id} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-neutral-50/50 transition-colors">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl p-2 bg-neutral-100 rounded-xl">
                          {member.avatar || '👤'}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-neutral-900">{member.name}</span>
                            {isCurrent && (
                              <span className="text-[10px] bg-neutral-900 text-white px-1.5 py-0.2 rounded font-medium">
                                Vous
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${roleCfg.color}`}>
                              {roleCfg.badge}
                            </span>
                            {member.status === 'suspended' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-800 border border-rose-300">
                                Suspendu
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-neutral-500 mt-0.5">
                            {member.email} · {member.phone} · Membre depuis {member.joinedAt}
                          </p>
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-2">
                        {canEditRoles && member.role !== 'owner' && !isCurrent && (
                          <button
                            onClick={() => openEditMember(member)}
                            className="px-2.5 py-1 text-xs text-neutral-700 hover:bg-neutral-100 border border-neutral-200 rounded-lg font-medium transition-colors"
                          >
                            Modifier rôle & droits
                          </button>
                        )}

                        {canSuspend && member.role !== 'owner' && !isCurrent && (
                          <button
                            onClick={() => handleToggleMemberStatus(member.id)}
                            className={`p-1.5 rounded-lg border text-xs transition-colors ${
                              member.status === 'active'
                                ? 'text-amber-600 hover:bg-amber-50 border-amber-200'
                                : 'text-emerald-600 hover:bg-emerald-50 border-emerald-200'
                            }`}
                            title={member.status === 'active' ? 'Suspendre' : 'Réactiver'}
                          >
                            {member.status === 'active' ? <Ban className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                          </button>
                        )}

                        {canManage && member.role !== 'owner' && !isCurrent && (
                          isConfirmingRemove ? (
                            <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 rounded-lg px-2 py-1">
                              <span className="text-[11px] text-rose-800 font-medium">Retirer ?</span>
                              <button
                                type="button"
                                onClick={() => handleConfirmRemoveMember(member.id)}
                                className="px-2 py-0.5 bg-rose-600 text-white rounded text-[11px] font-semibold hover:bg-rose-700"
                              >
                                Confirmer
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveMemberId(null)}
                                className="px-2 py-0.5 bg-white text-neutral-700 border border-neutral-200 rounded text-[11px] hover:bg-neutral-100"
                              >
                                Annuler
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmRemoveMemberId(member.id)}
                              className="p-1.5 rounded-lg border border-neutral-200 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              title="Supprimer le membre"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}

          {/* TAB 2: INVITE EMPLOYEE VIA WHATSAPP CODE */}
          {activeTab === 'invite' && (
            <div className="space-y-6">
              {createdInvitation && (
                <div className="p-5 rounded-2xl bg-emerald-50/80 border border-emerald-200 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-bold text-emerald-950">
                          Code unique généré pour {createdInvitation.name}
                        </h3>
                        <p className="text-xs text-emerald-800 mt-0.5">
                          Envoyez ce code sur WhatsApp. Une fois que l'employé saisit le code, vous devrez valider son accès dans l'onglet <strong>Invitations &amp; Demandes</strong>.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white rounded-xl border border-emerald-200">
                    <div>
                      <span className="text-[10px] uppercase font-bold tracking-wider text-neutral-400 block">
                        Code d'invitation unique
                      </span>
                      <span className="text-2xl font-mono font-black tracking-widest text-neutral-900 select-all">
                        {createdInvitation.token}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(createdInvitation.token)}
                        className="px-3 py-2 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-semibold text-neutral-800 flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedCode === createdInvitation.token ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="text-emerald-700">Copié</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-neutral-500" />
                            <span>Copier le code</span>
                          </>
                        )}
                      </button>

                      <a
                        href={buildInvitationWhatsAppUrl({
                          phone: createdInvitation.phone || '',
                          name: createdInvitation.name,
                          storeName: createdInvitation.storeName,
                          role: createdInvitation.role,
                          code: createdInvitation.token,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Envoyer sur WhatsApp</span>
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-900">
                    <span className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5" />
                      <strong className="font-mono">{createdInvitation.phone}</strong>
                      {createdInvitation.email ? ` · ${createdInvitation.email}` : ' · Sans e-mail'}
                    </span>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleCopyLink(createdInvitation.token)}
                        className="font-semibold underline hover:text-emerald-950 cursor-pointer"
                      >
                        {copiedToken === createdInvitation.token ? 'Lien copié !' : 'Copier le lien direct'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreatedInvitation(null);
                          setInviteMsg(null);
                          setActiveTab('invitations');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-neutral-900 text-white font-semibold hover:bg-neutral-800 cursor-pointer"
                      >
                        Voir les invitations
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <form onSubmit={handleSendInvite} className="space-y-6">
                {inviteMsg && inviteMsg.type === 'error' && (
                  <div className="p-3 text-xs rounded-xl flex items-center gap-2 border bg-rose-50 border-rose-200 text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                    <span>{inviteMsg.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Nom et prénom *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Ex: Awa Ndiaye"
                      value={inviteName}
                      onChange={(e) => setInviteName(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-2 focus:ring-neutral-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Numéro WhatsApp *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="Ex: +221 77 123 45 67"
                      value={invitePhone}
                      onChange={(e) => setInvitePhone(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-neutral-300 rounded-xl focus:ring-2 focus:ring-neutral-900 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      E-mail <span className="font-normal text-neutral-400">(facultatif)</span>
                    </label>
                    <input
                      type="email"
                      placeholder="Optionnel"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-2 focus:ring-neutral-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Role Picker */}
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-2">
                    Sélectionner un rôle de base pour cet employé :
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(['admin', 'manager', 'cashier', 'seller', 'stock_manager', 'delivery', 'accountant'] as UserRole[]).map((r) => {
                      const cfg = ROLE_LABELS[r];
                      if (!cfg) return null;
                      const isSelected = inviteRole === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => handleRoleSelectForInvite(r)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                            isSelected
                              ? 'border-neutral-900 bg-neutral-900 text-white shadow-md'
                              : 'border-neutral-200 bg-white hover:border-neutral-300 text-neutral-800'
                          }`}
                        >
                          <p className="text-xs font-bold">{cfg.badge}</p>
                          <p className={`text-[11px] mt-1 line-clamp-2 ${isSelected ? 'text-neutral-300' : 'text-neutral-500'}`}>
                            {cfg.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Granular Permission Checkboxes */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-neutral-700">
                      Permissions accordées ({customPerms.length} actives) :
                    </label>
                    <span className="text-[11px] text-neutral-500">
                      Vous pouvez affiner les droits individuellement
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto p-2 bg-neutral-50 rounded-xl border border-neutral-200">
                    {Object.entries(PERMISSION_LABELS).map(([key, info]) => {
                      const isChecked = customPerms.includes(key as PermissionKey);
                      return (
                        <label
                          key={key}
                          className={`flex items-start gap-2.5 p-2 rounded-lg border cursor-pointer text-xs transition-colors ${
                            isChecked
                              ? 'bg-white border-neutral-900 text-neutral-900 shadow-xs'
                              : 'bg-neutral-100/50 border-neutral-200 text-neutral-500 hover:bg-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleInvitePerm(key as PermissionKey)}
                            className="mt-0.5 rounded text-neutral-900 focus:ring-neutral-900"
                          />
                          <div>
                            <p className="font-semibold text-neutral-900">{info.name}</p>
                            <p className="text-[10px] text-neutral-500">{info.category} · {info.description}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-neutral-100">
                  <p className="text-[11px] text-neutral-500">
                    Un code unique sera généré. L'employé ne rejoint la boutique qu'après votre validation.
                  </p>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-6 py-2.5 bg-neutral-900 text-white rounded-xl text-xs font-semibold hover:bg-neutral-800 transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-400" />
                    {isSubmitting ? 'Génération du code...' : 'Générer le code WhatsApp'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: PENDING INVITATIONS & OWNER VALIDATION */}
          {activeTab === 'invitations' && (
            <div className="space-y-4">
              <p className="text-xs text-neutral-500">
                Suivez les codes envoyés sur WhatsApp et validez les demandes d'accès pour intégrer vos employés à {currentBoutique.name}.
              </p>

              {sortedBoutiqueInvitations.length === 0 ? (
                <div className="p-8 text-center bg-neutral-50 border border-dashed border-neutral-300 rounded-2xl">
                  <Mail className="w-8 h-8 text-neutral-400 mx-auto mb-2" />
                  <p className="text-xs font-semibold text-neutral-700">Aucune invitation ou demande</p>
                  <p className="text-xs text-neutral-500 mt-1">Créez une invitation WhatsApp pour générer un code unique.</p>
                </div>
              ) : (
                <div className="divide-y divide-neutral-100 border border-neutral-200 rounded-2xl overflow-hidden bg-white">
                  {sortedBoutiqueInvitations.map((inv) => {
                    const isAwaiting = inv.status === 'awaiting_approval';
                    const isPending = inv.status === 'pending';
                    const isAccepted = inv.status === 'accepted';
                    const isRejected = inv.status === 'rejected';
                    const isBusy = processingInvId === inv.id;
                    const waUrl = buildInvitationWhatsAppUrl({
                      phone: inv.phone || '',
                      name: inv.name,
                      storeName: inv.storeName || currentBoutique.name,
                      role: inv.role,
                      code: inv.token,
                    });

                    return (
                      <div
                        key={inv.id}
                        className={`p-4 flex flex-col gap-3 transition-colors ${
                          isAwaiting ? 'bg-amber-50/60' : 'hover:bg-neutral-50/50'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-neutral-900">{inv.name}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyCode(inv.token)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-neutral-100 hover:bg-neutral-200 border border-neutral-200 font-mono text-[11px] font-bold text-neutral-800 cursor-pointer"
                                title="Copier le code unique"
                              >
                                <span>{inv.token}</span>
                                {copiedCode === inv.token ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3 text-neutral-400" />
                                )}
                              </button>
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {ROLE_LABELS[inv.role]?.label || inv.role}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                  isAwaiting
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : isAccepted
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : isRejected
                                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                                    : 'bg-neutral-100 text-neutral-700 border-neutral-200'
                                }`}
                              >
                                {isAwaiting
                                  ? 'À valider'
                                  : isAccepted
                                  ? 'Validée'
                                  : isRejected
                                  ? 'Refusée'
                                  : 'Code envoyé'}
                              </span>
                            </div>

                            <p className="text-[11px] text-neutral-500 flex items-center gap-1.5 flex-wrap">
                              {inv.phone && (
                                <span className="font-mono text-neutral-700">{inv.phone}</span>
                              )}
                              <span>·</span>
                              <span>{inv.email ? inv.email : 'Sans e-mail'}</span>
                              <span>·</span>
                              <span>Invité par {inv.invitedBy}</span>
                              <span>·</span>
                              <span>{inv.permissions.length} permissions</span>
                            </p>

                            {isAwaiting && (
                              <div className="mt-2 p-2.5 rounded-lg bg-white border border-amber-200 text-[11px] text-neutral-700 flex items-center gap-2 flex-wrap">
                                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                                <span>
                                  Demande soumise par{' '}
                                  <strong className="text-neutral-900">
                                    {inv.requestedByName || 'Employé'}
                                  </strong>
                                  {inv.requestedByPhone ? ` (${inv.requestedByPhone})` : ''}
                                  {inv.requestedByEmail ? ` · ${inv.requestedByEmail}` : ''}
                                </span>
                              </div>
                            )}

                            {isAccepted && inv.approvedBy && (
                              <p className="text-[11px] text-emerald-700 font-medium">
                                Validée par {inv.approvedBy}
                                {inv.approvedAt ? ` le ${inv.approvedAt.substring(0, 10)}` : ''}
                              </p>
                            )}

                            {isRejected && inv.rejectedBy && (
                              <p className="text-[11px] text-rose-700 font-medium">
                                Refusée par {inv.rejectedBy}
                                {inv.rejectedAt ? ` le ${inv.rejectedAt.substring(0, 10)}` : ''}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {isAwaiting && (
                              canApproveRequests ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleApproveInvitation(inv.id)}
                                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                                  >
                                    {isBusy ? (
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Check className="w-3.5 h-3.5" />
                                    )}
                                    <span>Valider l'accès</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleRejectInvitation(inv.id)}
                                    className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50 transition-colors"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Refuser</span>
                                  </button>
                                </>
                              ) : (
                                <span className="text-[11px] text-amber-800 italic">
                                  Validation réservée au propriétaire
                                </span>
                              )
                            )}

                            {isPending && (
                              <>
                                <a
                                  href={waUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>WhatsApp</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(inv.token)}
                                  className="px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 hover:bg-neutral-100 text-neutral-700 flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  {copiedToken === inv.token ? (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                      <span className="text-emerald-700 font-semibold">Copié</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5 text-neutral-500" />
                                      <span>Lien</span>
                                    </>
                                  )}
                                </button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => handleCancelInvitation(inv.id)}
                              className="p-1.5 rounded-lg border border-neutral-200 text-neutral-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Supprimer l'invitation"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* EDIT MEMBER SUB-MODAL */}
          {editingMemberId && (
            <div className="fixed inset-0 z-60 bg-black/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-neutral-200">
                <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
                  <h3 className="text-sm font-bold text-neutral-900">Modifier les accès de l'employé</h3>
                  <button onClick={() => setEditingMemberId(null)} className="p-1 text-neutral-400 hover:text-neutral-900">
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="py-4 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Rôle assigné
                    </label>
                    <select
                      value={editRole}
                      onChange={(e) => {
                        const newR = e.target.value as UserRole;
                        setEditRole(newR);
                        setEditPerms(ROLE_PERMISSIONS[newR] || []);
                      }}
                      className="w-full px-3 py-2 text-xs border border-neutral-300 rounded-xl focus:ring-2 focus:ring-neutral-900 focus:outline-none"
                    >
                      <option value="admin">Administrateur Boutique</option>
                      <option value="manager">Gérant</option>
                      <option value="cashier">Caissier / Vendeur POS</option>
                      <option value="stock_manager">Gestionnaire de Stock</option>
                      <option value="accountant">Comptable</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-neutral-700 mb-1">
                      Permissions personnalisées ({editPerms.length})
                    </label>
                    <div className="max-h-48 overflow-y-auto space-y-1 p-2 bg-neutral-50 rounded-xl border border-neutral-200">
                      {Object.entries(PERMISSION_LABELS).map(([key, info]) => (
                        <label key={key} className="flex items-center gap-2 text-xs p-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editPerms.includes(key as PermissionKey)}
                            onChange={() => toggleEditPerm(key as PermissionKey)}
                            className="rounded text-neutral-900"
                          />
                          <span>{info.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                  <button
                    onClick={() => setEditingMemberId(null)}
                    className="px-4 py-2 text-xs text-neutral-600 hover:bg-neutral-100 rounded-xl"
                  >
                    Annuler
                  </button>
                  <button
                    onClick={saveEditMember}
                    className="px-4 py-2 bg-neutral-900 text-white rounded-xl text-xs font-semibold hover:bg-neutral-800"
                  >
                    Enregistrer les droits
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

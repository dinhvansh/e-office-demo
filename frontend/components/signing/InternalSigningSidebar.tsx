'use client';

import { CheckCircle, Clock, User, X, MessageSquare } from 'lucide-react';
import ApprovalHistory from './ApprovalHistory';

interface Signer {
  id: number;
  name: string;
  email: string;
  status: string;
  signed_at?: string;
  role: string;
  signing_order?: number;
}

interface Activity {
  id: number;
  user_name: string;
  action: string;
  timestamp: string;
}

interface Approval {
  id: number;
  status: string;
  comments?: string | null;
  approved_at?: string | null;
  rejected_at?: string | null;
  approver: {
    id: number;
    full_name: string;
    email: string;
    avatar_url?: string | null;
  };
}

interface InternalSigningSidebarProps {
  signers: Signer[];
  activities?: Activity[];
  currentSignerId: number;
  approvals?: Approval[];
}

export default function InternalSigningSidebar({
  signers,
  activities = [],
  currentSignerId,
  approvals = [],
}: InternalSigningSidebarProps) {
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'signed':
      case 'completed':
        return (
          <span className="inline-flex shrink-0 items-center gap-1 px-2 py-1 text-xs rounded-full font-medium bg-green-100 text-green-800">
            <CheckCircle className="w-3 h-3" />
            Đã ký
          </span>
        );
      case 'pending':
      case 'otp_sent':
        return (
          <span className="inline-flex shrink-0 items-center gap-1 px-2 py-1 text-xs rounded-full font-medium bg-blue-50 text-blue-700">
            <Clock className="w-3 h-3" />
            Chờ ký
          </span>
        );
      case 'rejected':
        return (
          <span className="inline-flex shrink-0 items-center gap-1 px-2 py-1 text-xs rounded-full font-medium bg-red-100 text-red-800">
            <X className="w-3 h-3" />
            Từ chối
          </span>
        );
      default:
        return (
          <span className="inline-flex shrink-0 items-center gap-1 px-2 py-1 text-xs rounded-full font-medium bg-slate-100 text-slate-800">
            <Clock className="w-3 h-3" />
            Chờ
          </span>
        );
    }
  };

  const formatDateTime = (dateString: string) => {
    const date = new Date(dateString);
    return date.toLocaleString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-4">
      {/* Approvals */}
      {approvals && approvals.length > 0 && (
        <ApprovalHistory approvals={approvals} />
      )}

      {/* Signers List */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <User className="w-4 h-4 text-slate-600" />
          Danh sách người ký
        </h3>
        
        <div className="space-y-3">
          {signers.map((signer) => (
            <div 
              key={signer.id}
              className={`p-3 rounded-lg border transition-all ${
                signer.id === currentSignerId
                  ? 'bg-white border-blue-200'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-start gap-3">
                {/* Order Badge */}
                <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-sm font-medium text-blue-700">
                  {signer.signing_order || '?'}
                </div>
                
                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-medium text-slate-900 text-sm truncate">
                      {signer.name || signer.email}
                    </span>
                    {getStatusBadge(signer.status)}
                  </div>
                  <p className="text-xs text-slate-600 truncate mb-1">
                    {signer.email}
                  </p>
                  {signer.signed_at && (
                    <p className="text-xs text-slate-500">
                      Đã ký: {formatDateTime(signer.signed_at)}
                    </p>
                  )}
                  {signer.id === currentSignerId && (
                    <p className="text-xs text-blue-600 font-medium mt-1">
                      Bạn
                    </p>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Activity History */}
      {activities.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-orange-600" />
            Lịch sử hoạt động
          </h3>
          
          <div className="space-y-3">
            {activities.map((activity) => (
              <div key={activity.id} className="flex items-start gap-3">
                <div className="flex-shrink-0 mt-1">
                  <CheckCircle className="w-4 h-4 text-green-600" />
                </div>
                
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-slate-900">
                    <span className="font-medium">{activity.user_name}</span>
                    {' '}
                    <span className="text-slate-600">{activity.action}</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {formatDateTime(activity.timestamp)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

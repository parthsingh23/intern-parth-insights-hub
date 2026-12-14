import ChatClient from '../../components/chat/ChatClient';
import { requirePermission } from '../../lib/auth';

export default async function ChatPage() {
  const user = await requirePermission('use_ai_chat');

  return (
    <ChatClient
      userId={user.user_id}
      userName={user.full_name}
      role={user.role}
      regionScope={user.region_scope}
      brandScope={user.brand_scope}
    />
  );
}

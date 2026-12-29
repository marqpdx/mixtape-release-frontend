// apps/mobile/src/navigation/AppNavigator.tsx

import { useRef, useEffect, useState } from 'react';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import type { NavigatorScreenParams } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { config } from '../config/env';
import type { MakerShop, PublicShop } from '../services/commons/types';
import { makerTheme } from '../screens/commons/theme';
import { useAuthStore } from '../stores/authStore';
import { useChatStore } from '../stores/chatStore';
import { useNotifications } from '../hooks/useNotifications';
import { ChatStateManager } from '../components/ChatStateManager';
import LoginScreen from '../screens/LoginScreen';
import NotebookScreen from '../screens/NotebookScreen';
import StudioScreen from '../screens/StudioScreen';
import MyChatsScreen from '../screens/MyChatsScreen';
import ListsScreen from '../screens/ListsScreen';
import BuildScreen from '../screens/BuildScreen';
import OpsScreen from '../screens/OpsScreen';
import FolioNotesScreen from '../screens/FolioNotesScreen';
import ShuttleScreen from '../screens/ShuttleScreen';
import ConsoleScreen from '../screens/ConsoleScreen';
import ProfileScreen from '../screens/ProfileScreen';
import GroupConversationsScreen from '../screens/GroupConversationsScreen';
import NewPersonalChatScreen from '../screens/NewPersonalChatScreen';
import NewGroupChatScreen from '../screens/NewGroupChatScreen';
import { ChatScreen } from '../screens/ChatScreen';
import ThreadDetailScreen from '../screens/ThreadDetailScreen';
import NewThreadScreen from '../screens/NewThreadScreen';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

// Tab order reflects ADR-0048's member-motivation gradient: capture for self →
// share outward → connect with others → don't forget actionables → develop ideas.
export type MainTabParamList = {
  Notebook: undefined;
  Storyline: undefined;
  Connect: undefined;
  Lists: undefined;
  Build: undefined;
  Folio: undefined;
  Shuttle: undefined;
};

export type RootStackParamList = {
  CommonsExplore: undefined;
  CommonsShopfront: { shop: PublicShop };
  CommonsPiece: { shop: PublicShop; leafId: string };
  CommonsCheckout: { shop: PublicShop; leafId: string };
  CommonsMaker: undefined;
  CommonsPost: { shop: MakerShop; leafId?: string };
  CommonsToday: { shop: MakerShop };
  CommonsPreview: { shop: MakerShop };
  Login: undefined;
  MainTabs: NavigatorScreenParams<MainTabParamList> | undefined;
  Profile: undefined;
  Console: undefined;
  Ops: undefined;
  Chat: { conversationId: string; title?: string };
  NewPersonalChat: undefined;
  GroupConversations: { groupSlug: string; groupName: string };
  NewGroupChat: { groupSlug: string; groupName: string };
  ThreadDetail: { forumSlug: string; discussionSlug: string; title: string; forumName: string };
  NewThread: undefined;
};

const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();
export const navigationRef = createNavigationContainerRef<RootStackParamList>();

// ============================================================================
// BOTTOM TAB NAVIGATOR
// ============================================================================

// ADR-0048 D2: the app remembers the last visited primary tab.
const LAST_TAB_KEY = 'mixtape.mobile.lastTab';
// Only these destinations are enabled during the current capture trials.
const TAB_NAMES = ['Notebook', 'Connect', 'Folio', 'Shuttle'] as const;
type TabName = (typeof TAB_NAMES)[number];

function isTabName(value: string | null): value is TabName {
  return value !== null && (TAB_NAMES as readonly string[]).includes(value);
}

function persistLastTab(name: TabName) {
  void AsyncStorage.setItem(LAST_TAB_KEY, name);
}

function MainTabs() {
  const unreadCounts = useChatStore((state) => state.unreadCounts);
  const totalUnread = Object.values(unreadCounts).reduce((sum, n) => sum + n, 0);
  const [initialRouteName, setInitialRouteName] = useState<TabName | null>(null);

  useEffect(() => {
    if (config.pilotCommons) { setInitialRouteName('Notebook'); return; }
    void AsyncStorage.getItem(LAST_TAB_KEY).then((value) => {
      setInitialRouteName(isTabName(value) ? value : 'Notebook');
    });
  }, []);

  if (!initialRouteName) {
    return null;
  }

  return (
    <Tab.Navigator
      initialRouteName={initialRouteName}
      screenListeners={({ route }) => ({
        tabPress: (event) => {
          if (!isTabName(route.name)) event.preventDefault();
        },
      })}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarItemStyle: { opacity: isTabName(route.name) ? 1 : 0.4 },
        tabBarButton: isTabName(route.name) ? undefined : (props) => (
          <PlatformPressable
            {...props}
            disabled
            accessibilityState={{ ...props.accessibilityState, disabled: true }}
          />
        ),
        tabBarActiveTintColor: '#0E5AA7',
        tabBarInactiveTintColor: '#6B8499',
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E0E8F0',
          borderTopWidth: 1,
          paddingBottom: 4,
        },
        tabBarIcon: ({ focused, color, size }) => {
          // Restored original Ionicons (2026-06-24) — kept Lists on Ionicons
          // too (was Lucide sticky-note from MX-V3) so the whole bar stays
          // on one icon set/stroke weight. Revisit once built and reviewed.
          const icons: Record<string, [string, string]> = {
            Notebook: ['book', 'book-outline'],
            Storyline: ['image', 'image-outline'],
            Connect: ['chatbubble', 'chatbubble-outline'],
            Lists: ['list', 'list-outline'],
            Build: ['hammer', 'hammer-outline'],
            Folio: ['library', 'library-outline'],
            Shuttle: ['paper-plane', 'paper-plane-outline'],
          };
          const [activeIcon, inactiveIcon] = icons[route.name] ?? ['ellipse', 'ellipse-outline'];
          const iconName = (focused ? activeIcon : inactiveIcon) as keyof typeof Ionicons.glyphMap;
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="Notebook"
        component={NotebookScreen}
        listeners={{ focus: () => { if (!config.pilotCommons) persistLastTab('Notebook'); } }}
      />
      {!config.pilotCommons && <>
      <Tab.Screen
        name="Storyline"
        component={StudioScreen}
      />
      <Tab.Screen
        name="Connect"
        component={MyChatsScreen}
        listeners={{ focus: () => persistLastTab('Connect') }}
        options={{
          tabBarBadge: totalUnread > 0 ? '' : undefined,
          tabBarBadgeStyle: { minWidth: 10, height: 10, borderRadius: 5, paddingHorizontal: 0 },
        }}
      />
      <Tab.Screen
        name="Lists"
        component={ListsScreen}
      />
      <Tab.Screen
        name="Build"
        component={BuildScreen}
        options={{ tabBarButton: () => null, tabBarItemStyle: { display: 'none' } }}
      />
      {/* Folio is fifth in the visible bar, immediately before Shuttle. */}
      <Tab.Screen
        name="Folio"
        component={FolioNotesScreen}
        listeners={{ focus: () => persistLastTab('Folio') }}
      />
      <Tab.Screen
        name="Shuttle"
        component={ShuttleScreen}
        listeners={{ focus: () => persistLastTab('Shuttle') }}
      />
      </>}
    </Tab.Navigator>
  );
}

// ============================================================================
// ROOT NAVIGATOR
// ============================================================================

export default function AppNavigator() {
  // Read auth state from the store — LoginScreen calls authStore.setUser() on success,
  // ProfileScreen calls authStore.logout(), and the navigator responds automatically.
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accountId = useAuthStore(state => state.user?.id);

  // Buffer notification targets that arrive before auth is confirmed (e.g. cold-start tap).
  const pendingNavigationRef = useRef<{ conversationId: string; title?: string } | null>(null);

  useNotifications((target) => {
    if (config.pilotCommons || !target.conversationId) return;

    if (!navigationRef.isReady() || !isAuthenticated) {
      pendingNavigationRef.current = { conversationId: target.conversationId, title: target.title };
      return;
    }

    navigationRef.navigate('Chat', {
      conversationId: target.conversationId,
      title: target.title,
    });
  });

  // Drain buffered navigation target once auth is confirmed.
  useEffect(() => {
    if (config.pilotCommons || !isAuthenticated || !pendingNavigationRef.current) return;

    const target = pendingNavigationRef.current;
    pendingNavigationRef.current = null;

    // Defer one tick to ensure NavigationContainer is ready.
    setTimeout(() => {
      if (navigationRef.isReady()) {
        navigationRef.navigate('Chat', {
          conversationId: target.conversationId,
          title: target.title,
        });
      }
    }, 0);
  }, [isAuthenticated]);

  return (
    <NavigationContainer ref={navigationRef}>
      {isAuthenticated && !config.pilotCommons && <ChatStateManager />}

      <RootStack.Navigator key={config.pilotCommons ? `pilot-${accountId ?? "guest"}` : "standard"} screenOptions={{ headerShown: false }}>
        {config.pilotCommons && config.commonsMapPreview && <>
          <RootStack.Screen name="CommonsExplore" getComponent={() => require('../screens/commons/CommonsMapScreen').default} options={{ headerShown: true, title: 'Explore Portland', headerTintColor: makerTheme.colors.text }} />
          <RootStack.Screen name="CommonsShopfront" getComponent={() => require('../screens/commons/ShopfrontPreviewScreen').PublicShopfrontScreen} options={{ headerShown: true, title: 'Shopfront', headerTintColor: makerTheme.colors.text }} />
          <RootStack.Screen name="CommonsCheckout" getComponent={() => require('../screens/commons/CommonsCheckoutScreen').default} options={{ headerShown: true, title: 'Test purchase', headerTintColor: makerTheme.colors.text }} />
          <RootStack.Screen name="CommonsPiece" getComponent={() => require('../screens/commons/CommonsPieceScreen').default} options={{ headerShown: true, title: 'Piece', headerTintColor: makerTheme.colors.text }} />
        </>}
        {!isAuthenticated ? (
          <RootStack.Screen name="Login">
            {() => <LoginScreen onLoginSuccess={() => {}} />}
          </RootStack.Screen>
        ) : (
          <>
            <RootStack.Screen name="MainTabs" component={MainTabs} />
            {config.pilotCommons ? <>
              <RootStack.Screen name="Profile" getComponent={() => require('../screens/commons/AccountScreen').default} options={{ headerShown: true, title: 'Account', headerTintColor: makerTheme.colors.text }} />
              <RootStack.Screen name="CommonsMaker" getComponent={() => require('../screens/commons/CounterScreen').default} options={{ headerShown: true, title: 'Counter', headerTintColor: makerTheme.colors.text }} />
              <RootStack.Screen name="CommonsPost" getComponent={() => require('../screens/commons/PostPieceScreen').default} options={{ headerShown: true, title: 'Post a piece', headerTintColor: makerTheme.colors.text }} />
              <RootStack.Screen name="CommonsToday" getComponent={() => require('../screens/commons/TodayFiveScreen').default} options={{ headerShown: true, title: 'Today’s 5', headerTintColor: makerTheme.colors.text }} />
              <RootStack.Screen name="CommonsPreview" getComponent={() => require('../screens/commons/ShopfrontPreviewScreen').default} options={{ headerShown: true, title: 'Shopfront preview', headerTintColor: makerTheme.colors.text }} />
            </> : <>
            <RootStack.Screen
              name="Profile"
              component={ProfileScreen}
              options={{ headerShown: false, presentation: 'modal' }}
            />
            {/* Console/Ops moved off the primary tab bar under ADR-0048 MX-10 — reached from Profile's Tools section */}
            <RootStack.Screen
              name="Console"
              component={ConsoleScreen}
              options={{ headerShown: false, presentation: 'card' }}
            />
            <RootStack.Screen
              name="Ops"
              component={OpsScreen}
              options={{ headerShown: false, presentation: 'card' }}
            />
            <RootStack.Screen
              name="Chat"
              component={ChatScreen}
              options={({ route }) => ({
                headerShown: true,
                title: route.params?.title || 'Chat',
                presentation: 'card',
              })}
            />
            <RootStack.Screen
              name="NewPersonalChat"
              component={NewPersonalChatScreen}
              options={{ headerShown: false, presentation: 'modal' }}
            />
            <RootStack.Screen
              name="GroupConversations"
              component={GroupConversationsScreen}
              options={({ route }) => ({
                headerShown: true,
                title: route.params?.groupName || 'Group Conversations',
                presentation: 'card',
              })}
            />
            <RootStack.Screen
              name="NewGroupChat"
              component={NewGroupChatScreen}
              options={{ headerShown: false, presentation: 'modal' }}
            />
            <RootStack.Screen
              name="ThreadDetail"
              component={ThreadDetailScreen}
              options={{ headerShown: false, presentation: 'card' }}
            />
            <RootStack.Screen
              name="NewThread"
              component={NewThreadScreen}
              options={{ headerShown: false, presentation: 'modal' }}
            />
            </>}
          </>
        )}
      </RootStack.Navigator>
    </NavigationContainer>
  );
}

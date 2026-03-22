import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const EXPO_PUBLIC_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const SCREEN_WIDTH = Dimensions.get('window').width;

interface Skill {
  id: string;
  name: string;
  description: string;
  platform: string;
  url?: string;
  category: string;
  riskTier: string;
  complianceNotes: string;
  summary: string;
  rating: number;
  reviewCount: number;
  tags: string[];
  relevanceScore?: number;
}

interface HuntResult {
  id: string;
  source: string;
  url: string;
  title: string;
  description: string;
  extractedSkill: string;
  riskTier: string;
  huntedAt: string;
  perplexityFormat?: {
    name: string;
    description: string;
    source_url: string;
    risk_level: string;
    import_instructions: string;
  };
}

export default function SkillHunterHome() {
  const [searchQuery, setSearchQuery] = useState('');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('search');
  const [powerUserMode, setPowerUserMode] = useState(false);
  const [discoverSkills, setDiscoverSkills] = useState<Skill[]>([]);
  const [huntResults, setHuntResults] = useState<HuntResult[]>([]);
  const [isHunting, setIsHunting] = useState(false);
  const [huntQuery, setHuntQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Load discover feed on mount
  useEffect(() => {
    console.log('Component mounted, loading discover feed');
    loadDiscoverFeed();
    loadHuntResults();
  }, []);
  
  // Debug active tab changes
  useEffect(() => {
    console.log('Active tab changed to:', activeTab);
  }, [activeTab]);

  const loadHuntResults = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt/results?limit=20`);
      const data = await response.json();
      console.log('Hunt results loaded:', data.length);
      setHuntResults(data);
    } catch (error) {
      console.error('Error loading hunt results:', error);
    }
  };

  const handleHunt = async () => {
    if (!huntQuery.trim()) return;

    setIsHunting(true);
    try {
      console.log('Starting hunt for:', huntQuery);
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: huntQuery,
          sources: ['hackernews', 'github'],
          limit: 5,
        }),
      });

      const data = await response.json();
      console.log('Hunt complete:', data);
      
      // Reload hunt results
      await loadHuntResults();
      setHuntQuery('');
    } catch (error) {
      console.error('Hunt error:', error);
    } finally {
      setIsHunting(false);
    }
  };

  const copyToClipboard = async (text: string, id: string) => {
    try {
      // For web, use navigator.clipboard
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      }
    } catch (error) {
      console.error('Copy error:', error);
    }
  };

  const loadDiscoverFeed = async () => {
    try {
      console.log('Loading discover feed from:', `${EXPO_PUBLIC_BACKEND_URL}/api/discover?limit=10`);
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/discover?limit=10`);
      console.log('Discover response status:', response.status);
      const data = await response.json();
      console.log('Discover data received:', data.length, 'skills');
      setDiscoverSkills(data);
    } catch (error) {
      console.error('Error loading discover feed:', error);
    }
  };

  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setLoading(true);
    try {
      console.log('Searching for:', searchQuery, 'powerMode:', powerUserMode);
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: searchQuery,
          filters: {},
          powerUserMode,
        }),
      });

      console.log('Search response status:', response.status);
      const data = await response.json();
      console.log('Search data received:', data.skills?.length || 0, 'skills');
      setSkills(data.skills);
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (tier: string) => {
    switch (tier) {
      case 'green':
        return '#10b981';
      case 'yellow':
        return '#f59e0b';
      case 'red':
        return '#ef4444';
      default:
        return '#6b7280';
    }
  };

  const getRiskLabel = (tier: string) => {
    switch (tier) {
      case 'green':
        return 'Vanilla';
      case 'yellow':
        return 'Experimental';
      case 'red':
        return 'Power User';
      default:
        return 'Unknown';
    }
  };

  const renderSkillCard = (skill: Skill) => (
    <View key={skill.id} style={styles.skillCard}>
      {/* Header */}
      <View style={styles.skillHeader}>
        <View style={styles.skillTitleRow}>
          <Text style={styles.skillName} numberOfLines={1}>
            {skill.name}
          </Text>
          <View
            style={[
              styles.riskBadge,
              { backgroundColor: getRiskColor(skill.riskTier) },
            ]}
          >
            <Text style={styles.riskBadgeText}>{getRiskLabel(skill.riskTier)}</Text>
          </View>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.platform}>{skill.platform}</Text>
          <Text style={styles.separator}>•</Text>
          <Text style={styles.category}>{skill.category}</Text>
        </View>
      </View>

      {/* Summary */}
      <Text style={styles.summary} numberOfLines={2}>
        {skill.summary}
      </Text>

      {/* Tags */}
      <View style={styles.tagsRow}>
        {skill.tags.slice(0, 3).map((tag, idx) => (
          <View key={idx} style={styles.tag}>
            <Text style={styles.tagText}>{tag}</Text>
          </View>
        ))}
      </View>

      {/* Footer */}
      <View style={styles.skillFooter}>
        <View style={styles.ratingRow}>
          <Ionicons name="star" size={14} color="#fbbf24" />
          <Text style={styles.ratingText}>
            {skill.rating.toFixed(1)} ({skill.reviewCount})
          </Text>
        </View>
        <TouchableOpacity style={styles.viewButton}>
          <Text style={styles.viewButtonText}>View Details</Text>
          <Ionicons name="chevron-forward" size={16} color="#60a5fa" />
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderSearchTab = () => (
    <View style={styles.tabContent}>
      {/* Search Header */}
      <View style={styles.searchHeader}>
        <Text style={styles.title}>🔍 SkillHunter</Text>
        <Text style={styles.subtitle}>Discover powerful AI skills & subagents</Text>
      </View>

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInputWrapper}>
          <Ionicons name="search" size={20} color="#6b7280" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search skills (try 'sushi scraper')"
            placeholderTextColor="#6b7280"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearch}
          />
        </View>
        <TouchableOpacity style={styles.searchButton} onPress={handleSearch}>
          <Text style={styles.searchButtonText}>Search</Text>
        </TouchableOpacity>
      </View>

      {/* Power User Mode Toggle */}
      <TouchableOpacity
        style={styles.powerModeToggle}
        onPress={() => setPowerUserMode(!powerUserMode)}
      >
        <View style={styles.powerModeLeft}>
          <Ionicons
            name={powerUserMode ? 'flash' : 'flash-outline'}
            size={20}
            color={powerUserMode ? '#ef4444' : '#6b7280'}
          />
          <Text
            style={[
              styles.powerModeText,
              powerUserMode && styles.powerModeTextActive,
            ]}
          >
            Power User Mode
          </Text>
        </View>
        <Text style={styles.powerModeHint}>
          {powerUserMode ? 'Grey skills boosted +20%' : 'Boost experimental skills'}
        </Text>
      </TouchableOpacity>

      {/* Results */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#60a5fa" />
          <Text style={styles.loadingText}>Searching...</Text>
        </View>
      ) : skills.length > 0 ? (
        <ScrollView
          style={styles.resultsScroll}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.resultsHeader}>
            {skills.length} skills found
          </Text>
          {skills.map(renderSkillCard)}
          <View style={styles.bottomSpacer} />
        </ScrollView>
      ) : (
        <View style={styles.emptyState}>
          <Ionicons name="search-outline" size={48} color="#374151" />
          <Text style={styles.emptyStateText}>Search for AI skills & subagents</Text>
          <Text style={styles.emptyStateHint}>Try: "web scraping", "automation", "research"</Text>
        </View>
      )}
    </View>
  );

  const renderDiscoverTab = () => (
    <View style={styles.tabContent}>
      <View style={styles.discoverHeader}>
        <Text style={styles.title}>🌟 Discover</Text>
        <Text style={styles.subtitle}>Curated power tools & grey skills</Text>
      </View>

      <ScrollView
        style={styles.resultsScroll}
        showsVerticalScrollIndicator={false}
      >
        {discoverSkills.length > 0 ? (
          <>
            {discoverSkills.map(renderSkillCard)}
            <View style={styles.bottomSpacer} />
          </>
        ) : (
          <View style={styles.emptyState}>
            <ActivityIndicator size="large" color="#60a5fa" />
            <Text style={styles.loadingText}>Loading skills...</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );

  const renderFavoritesTab = () => (
    <View style={styles.tabContent}>
      <View style={styles.discoverHeader}>
        <Text style={styles.title}>❤️ Favorites</Text>
        <Text style={styles.subtitle}>Your saved skills</Text>
      </View>
      <View style={styles.emptyState}>
        <Ionicons name="heart-outline" size={48} color="#374151" />
        <Text style={styles.emptyStateText}>No favorites yet</Text>
        <Text style={styles.emptyStateHint}>Save skills to access them here</Text>
      </View>
    </View>
  );

  const renderProfileTab = () => (
    <View style={styles.tabContent}>
      <View style={styles.discoverHeader}>
        <Text style={styles.title}>👤 Profile</Text>
        <Text style={styles.subtitle}>Settings & preferences</Text>
      </View>
      <View style={styles.profileCard}>
        <View style={styles.profileItem}>
          <Ionicons name="shield-checkmark" size={24} color="#60a5fa" />
          <View style={styles.profileItemText}>
            <Text style={styles.profileItemTitle}>Compliance Mode</Text>
            <Text style={styles.profileItemSubtitle}>Transparency-first</Text>
          </View>
        </View>
        <View style={styles.profileItem}>
          <Ionicons name="code-slash" size={24} color="#60a5fa" />
          <View style={styles.profileItemText}>
            <Text style={styles.profileItemTitle}>Version</Text>
            <Text style={styles.profileItemSubtitle}>SkillHunter v1.0</Text>
          </View>
        </View>
      </View>
    </View>
  );

  const renderHuntTab = () => (
    <View style={styles.tabContent}>
      <View style={styles.discoverHeader}>
        <Text style={styles.title}>🕷️ Hunt</Text>
        <Text style={styles.subtitle}>Autonomous AI skills discovery</Text>
      </View>

      {/* Hunt Controls */}
      <View style={styles.huntControls}>
        <View style={styles.searchInputWrapper}>
          <Ionicons name="flash" size={20} color="#ef4444" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Hunt query (e.g. 'sushi scraper')"
            placeholderTextColor="#6b7280"
            value={huntQuery}
            onChangeText={setHuntQuery}
            onSubmitEditing={handleHunt}
          />
        </View>
        <TouchableOpacity
          style={[styles.huntButton, isHunting && styles.huntButtonActive]}
          onPress={handleHunt}
          disabled={isHunting}
        >
          {isHunting ? (
            <ActivityIndicator size="small" color="#ffffff" />
          ) : (
            <Text style={styles.huntButtonText}>Hunt Now</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Hunting Indicator */}
      {isHunting && (
        <View style={styles.huntingIndicator}>
          <View style={styles.huntingDot} />
          <Text style={styles.huntingText}>
            🟢 Hunting across HackerNews & GitHub...
          </Text>
        </View>
      )}

      {/* Hunt Results */}
      <ScrollView style={styles.resultsScroll} showsVerticalScrollIndicator={false}>
        {huntResults.length > 0 ? (
          <>
            <Text style={styles.resultsHeader}>
              🎯 {huntResults.length} skills hunted
            </Text>
            {huntResults.map((result) => (
              <View key={result.id} style={styles.huntCard}>
                {/* Header */}
                <View style={styles.skillHeader}>
                  <View style={styles.skillTitleRow}>
                    <Text style={styles.skillName} numberOfLines={1}>
                      {result.title}
                    </Text>
                    <View
                      style={[
                        styles.riskBadge,
                        { backgroundColor: getRiskColor(result.riskTier) },
                      ]}
                    >
                      <Text style={styles.riskBadgeText}>
                        {getRiskLabel(result.riskTier)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={styles.platform}>{result.source}</Text>
                    <Text style={styles.separator}>•</Text>
                    <Text style={styles.category}>
                      {new Date(result.huntedAt).toLocaleDateString()}
                    </Text>
                  </View>
                </View>

                {/* Description */}
                <Text style={styles.summary} numberOfLines={3}>
                  {result.description}
                </Text>

                {/* Actions */}
                <View style={styles.huntActions}>
                  <TouchableOpacity
                    style={styles.perplexityButton}
                    onPress={() =>
                      copyToClipboard(
                        JSON.stringify(result.perplexityFormat, null, 2),
                        result.id
                      )
                    }
                  >
                    <Ionicons name="copy-outline" size={16} color="#60a5fa" />
                    <Text style={styles.perplexityButtonText}>
                      {copiedId === result.id ? 'Copied!' : 'Copy Perplexity JSON'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.urlButton}
                    onPress={() => console.log('Open URL:', result.url)}
                  >
                    <Ionicons name="open-outline" size={16} color="#9ca3af" />
                  </TouchableOpacity>
                </View>
              </View>
            ))}
            <View style={styles.bottomSpacer} />
          </>
        ) : (
          <View style={styles.emptyState}>
            <Ionicons name="telescope-outline" size={48} color="#374151" />
            <Text style={styles.emptyStateText}>No hunts yet</Text>
            <Text style={styles.emptyStateHint}>
              Try: "gluten sushi scraper", "IEP automation"
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0c0c0c" />

      {/* Main Content */}
      <View style={styles.mainContent}>
        {(() => {
          console.log('Rendering main content, activeTab:', activeTab);
          if (activeTab === 'search') return renderSearchTab();
          if (activeTab === 'discover') return renderDiscoverTab();
          if (activeTab === 'hunt') return renderHuntTab();
          if (activeTab === 'favorites') return renderFavoritesTab();
          if (activeTab === 'profile') return renderProfileTab();
          return renderSearchTab();
        })()}
      </View>

      {/* Bottom Navigation */}
      <View style={styles.bottomNav}>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('search')}
        >
          <Ionicons
            name={activeTab === 'search' ? 'search' : 'search-outline'}
            size={24}
            color={activeTab === 'search' ? '#60a5fa' : '#6b7280'}
          />
          <Text
            style={[
              styles.navLabel,
              activeTab === 'search' && styles.navLabelActive,
            ]}
          >
            Search
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('discover')}
        >
          <Ionicons
            name={activeTab === 'discover' ? 'sparkles' : 'sparkles-outline'}
            size={24}
            color={activeTab === 'discover' ? '#60a5fa' : '#6b7280'}
          />
          <Text
            style={[
              styles.navLabel,
              activeTab === 'discover' && styles.navLabelActive,
            ]}
          >
            Discover
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          onPress={() => {
            console.log('Hunt tab clicked, setting activeTab to hunt');
            setActiveTab('hunt');
          }}
        >
          <Ionicons
            name={activeTab === 'hunt' ? 'flash' : 'flash-outline'}
            size={24}
            color={activeTab === 'hunt' ? '#ef4444' : '#6b7280'}
          />
          <Text
            style={[
              styles.navLabel,
              activeTab === 'hunt' && { color: '#ef4444' },
            ]}
          >
            Hunt
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.navItem}
          onPress={() => setActiveTab('profile')}
        >
          <Ionicons
            name={activeTab === 'profile' ? 'person' : 'person-outline'}
            size={24}
            color={activeTab === 'profile' ? '#60a5fa' : '#6b7280'}
          />
          <Text
            style={[
              styles.navLabel,
              activeTab === 'profile' && styles.navLabelActive,
            ]}
          >
            Profile
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0c0c',
  },
  mainContent: {
    flex: 1,
    paddingTop: 50,
  },
  tabContent: {
    flex: 1,
    paddingHorizontal: 16,
  },
  searchHeader: {
    marginBottom: 24,
  },
  discoverHeader: {
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: '#9ca3af',
  },
  searchContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  searchInputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1f1f1f',
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    height: 48,
    color: '#ffffff',
    fontSize: 16,
  },
  searchButton: {
    backgroundColor: '#60a5fa',
    paddingHorizontal: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  powerModeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1f1f1f',
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  powerModeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  powerModeText: {
    color: '#9ca3af',
    fontSize: 14,
    fontWeight: '600',
  },
  powerModeTextActive: {
    color: '#ef4444',
  },
  powerModeHint: {
    color: '#6b7280',
    fontSize: 12,
  },
  resultsScroll: {
    flex: 1,
  },
  resultsHeader: {
    color: '#9ca3af',
    fontSize: 14,
    marginBottom: 12,
    fontWeight: '600',
  },
  skillCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  skillHeader: {
    marginBottom: 12,
  },
  skillTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  skillName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#ffffff',
    flex: 1,
    marginRight: 8,
  },
  riskBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  riskBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  platform: {
    color: '#60a5fa',
    fontSize: 13,
    fontWeight: '600',
  },
  separator: {
    color: '#6b7280',
    fontSize: 13,
  },
  category: {
    color: '#9ca3af',
    fontSize: 13,
  },
  summary: {
    color: '#d1d5db',
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 12,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  tag: {
    backgroundColor: '#2a2a2a',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  tagText: {
    color: '#9ca3af',
    fontSize: 12,
  },
  skillFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ratingText: {
    color: '#9ca3af',
    fontSize: 13,
  },
  viewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewButtonText: {
    color: '#60a5fa',
    fontSize: 14,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: '#9ca3af',
    fontSize: 14,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  emptyStateText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },
  emptyStateHint: {
    color: '#6b7280',
    fontSize: 14,
  },
  profileCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    gap: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  profileItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  profileItemText: {
    flex: 1,
  },
  profileItemTitle: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 2,
  },
  profileItemSubtitle: {
    color: '#9ca3af',
    fontSize: 14,
  },
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: '#1f1f1f',
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
    paddingBottom: 8,
    paddingTop: 8,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  navLabel: {
    color: '#6b7280',
    fontSize: 12,
    marginTop: 4,
  },
  navLabelActive: {
    color: '#60a5fa',
  },
  bottomSpacer: {
    height: 20,
  },
  huntControls: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  huntButton: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 20,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 100,
  },
  huntButtonActive: {
    opacity: 0.7,
  },
  huntButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
  huntingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1f2937',
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
    gap: 8,
  },
  huntingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10b981',
  },
  huntingText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
  huntCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  huntActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
  },
  perplexityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1e3a8a',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  perplexityButtonText: {
    color: '#60a5fa',
    fontSize: 13,
    fontWeight: '600',
  },
  urlButton: {
    padding: 8,
  },
});

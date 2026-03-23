import React, { useState, useEffect, useCallback } from 'react';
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
  RefreshControl,
  Modal,
  Linking,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const EXPO_PUBLIC_BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const SCREEN_WIDTH = Dimensions.get('window').width;

// ============ TYPES ============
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

interface RevenueData {
  total_skills: number;
  total_daily_revenue: number;
  total_monthly_revenue: number;
  total_yearly_revenue: number;
  breakdown: {
    red: { count: number; daily: number };
    yellow: { count: number; daily: number };
    green: { count: number; daily: number };
  };
  top_earners: Array<{
    skill_name: string;
    daily_avg: number;
    tier: string;
    category: string;
  }>;
}

interface ResearchData {
  skill: string;
  github_forks: Array<{
    name: string;
    url: string;
    stars: number;
    description: string;
  }>;
  reddit_threads: Array<{
    title: string;
    url: string;
    subreddit: string;
    score: number;
  }>;
  upgrade: {
    version: string;
    enhancements: string[];
    upgraded_description: string;
    grey_potential: string;
    money_potential: string;
  };
}

interface DeployPackage {
  skill: {
    id: string;
    title: string;
    description: string;
    url: string;
    riskTier: string;
    source: string;
  };
  perplexity_json: {
    collection_name: string;
    description: string;
    source_url: string;
    claude_prompt: string;
    import_instructions: string;
  };
  grey_man_config: {
    auto_run: boolean;
    schedule: string;
    revenue_tracking: boolean;
  };
  revenue_estimate: {
    daily_avg: number;
    monthly_estimate: number;
    category: string;
  };
}

// ============ CATEGORY PILLS ============
const CATEGORIES = [
  { id: 'all', name: 'All', icon: 'apps', color: '#60a5fa' },
  { id: 'red', name: 'Power', icon: 'flash', color: '#ef4444' },
  { id: 'yellow', name: 'Experimental', icon: 'flask', color: '#f59e0b' },
  { id: 'scrapers', name: 'Scrapers', icon: 'code-slash', color: '#8b5cf6' },
  { id: 'crypto', name: 'Crypto', icon: 'logo-bitcoin', color: '#10b981' },
  { id: 'automation', name: 'Automation', icon: 'cog', color: '#6366f1' },
];

// ============ MAIN COMPONENT ============
export default function WebSkillVacuumV2() {
  // Tab state
  const [activeTab, setActiveTab] = useState<'discover' | 'detail' | 'research' | 'deploy' | 'revenue'>('discover');
  
  // Data state
  const [skills, setSkills] = useState<HuntResult[]>([]);
  const [filteredSkills, setFilteredSkills] = useState<HuntResult[]>([]);
  const [selectedSkill, setSelectedSkill] = useState<HuntResult | null>(null);
  const [researchData, setResearchData] = useState<ResearchData | null>(null);
  const [deployPackage, setDeployPackage] = useState<DeployPackage | null>(null);
  const [revenueData, setRevenueData] = useState<RevenueData | null>(null);
  const [stats, setStats] = useState<any>(null);
  
  // UI state
  const [isLoading, setIsLoading] = useState(false);
  const [isHunting, setIsHunting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [huntQuery, setHuntQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  
  // ============ LOAD DATA ============
  useEffect(() => {
    loadAllData();
  }, []);
  
  const loadAllData = async () => {
    setIsLoading(true);
    await Promise.all([
      loadSkills(),
      loadStats(),
      loadRevenue(),
    ]);
    setIsLoading(false);
  };
  
  const loadSkills = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt/results?limit=100`);
      const data = await response.json();
      setSkills(data);
      setFilteredSkills(data);
    } catch (error) {
      console.error('Error loading skills:', error);
    }
  };
  
  const loadStats = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt/stats`);
      const data = await response.json();
      setStats(data);
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };
  
  const loadRevenue = async () => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/revenue/dashboard`);
      const data = await response.json();
      setRevenueData(data.dashboard);
    } catch (error) {
      console.error('Error loading revenue:', error);
    }
  };
  
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAllData();
    setRefreshing(false);
  }, []);
  
  // ============ HUNT ============
  const handleHunt = async () => {
    if (!huntQuery.trim()) return;
    
    setIsHunting(true);
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/hunt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: huntQuery,
          sources: ['hackernews', 'github', 'reddit', '4chan'],
          limit: 30,
        }),
      });
      
      const data = await response.json();
      console.log('Hunt complete:', data.message);
      
      await loadAllData();
      setHuntQuery('');
    } catch (error) {
      console.error('Hunt error:', error);
    } finally {
      setIsHunting(false);
    }
  };
  
  // ============ FILTER ============
  const filterSkills = (category: string) => {
    setSelectedCategory(category);
    
    if (category === 'all') {
      setFilteredSkills(skills);
    } else if (category === 'red' || category === 'yellow') {
      setFilteredSkills(skills.filter(s => s.riskTier === category));
    } else if (category === 'scrapers') {
      setFilteredSkills(skills.filter(s => 
        s.title.toLowerCase().includes('scraper') || 
        s.description.toLowerCase().includes('scraper') ||
        s.description.toLowerCase().includes('bot')
      ));
    } else if (category === 'crypto') {
      setFilteredSkills(skills.filter(s => 
        s.title.toLowerCase().includes('trading') || 
        s.description.toLowerCase().includes('crypto') ||
        s.description.toLowerCase().includes('money')
      ));
    } else if (category === 'automation') {
      setFilteredSkills(skills.filter(s => 
        s.title.toLowerCase().includes('automation') || 
        s.description.toLowerCase().includes('workflow') ||
        s.description.toLowerCase().includes('agent')
      ));
    }
  };
  
  // ============ SKILL ACTIONS ============
  const openSkillDetail = (skill: HuntResult) => {
    setSelectedSkill(skill);
    setActiveTab('detail');
    loadResearch(skill.id);
    loadDeployPackage(skill.id);
  };
  
  const loadResearch = async (skillId: string) => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/research/${skillId}`);
      const data = await response.json();
      setResearchData(data.research);
    } catch (error) {
      console.error('Error loading research:', error);
    }
  };
  
  const loadDeployPackage = async (skillId: string) => {
    try {
      const response = await fetch(`${EXPO_PUBLIC_BACKEND_URL}/api/deploy/${skillId}`);
      const data = await response.json();
      setDeployPackage(data);
    } catch (error) {
      console.error('Error loading deploy package:', error);
    }
  };
  
  // ============ CLIPBOARD ============
  const copyToClipboard = async (text: string, label: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedText(label);
        setTimeout(() => setCopiedText(null), 2000);
      }
    } catch (error) {
      console.error('Copy error:', error);
    }
  };
  
  const openURL = (url: string) => {
    Linking.openURL(url);
  };
  
  // ============ HELPERS ============
  const getRiskColor = (tier: string) => {
    switch (tier) {
      case 'red': return '#ef4444';
      case 'yellow': return '#f59e0b';
      case 'green': return '#10b981';
      default: return '#6b7280';
    }
  };
  
  const getRiskEmoji = (tier: string) => {
    switch (tier) {
      case 'red': return '🔴';
      case 'yellow': return '🟡';
      case 'green': return '🟢';
      default: return '⚪';
    }
  };
  
  const getRiskLabel = (tier: string) => {
    switch (tier) {
      case 'red': return 'Power User';
      case 'yellow': return 'Experimental';
      case 'green': return 'Vanilla';
      default: return 'Unknown';
    }
  };

  // ============ RENDER DISCOVER TAB ============
  const renderDiscoverTab = () => (
    <View style={styles.tabContent}>
      {/* Header with Stats */}
      <View style={styles.discoverHeader}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.headerTitle}>🕷️ WebSkillVacuum</Text>
          <Text style={styles.versionBadge}>v2.0</Text>
        </View>
        <Text style={styles.headerSubtitle}>
          {stats?.total || 0} skills hunted • ${revenueData?.total_daily_revenue?.toFixed(0) || 0}/day potential
        </Text>
      </View>
      
      {/* Hunt Input */}
      <View style={styles.huntRow}>
        <View style={styles.huntInputWrapper}>
          <Ionicons name="flash" size={20} color="#ef4444" />
          <TextInput
            style={styles.huntInput}
            placeholder="Hunt: scraper | jailbreak | automation"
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
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.huntButtonText}>Hunt</Text>
          )}
        </TouchableOpacity>
      </View>
      
      {/* Category Pills */}
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        style={styles.categoryScroll}
        contentContainerStyle={styles.categoryContainer}
      >
        {CATEGORIES.map((cat) => (
          <TouchableOpacity
            key={cat.id}
            style={[
              styles.categoryPill,
              selectedCategory === cat.id && { backgroundColor: cat.color }
            ]}
            onPress={() => filterSkills(cat.id)}
          >
            <Ionicons 
              name={cat.icon as any} 
              size={16} 
              color={selectedCategory === cat.id ? '#fff' : cat.color} 
            />
            <Text style={[
              styles.categoryText,
              selectedCategory === cat.id && { color: '#fff' }
            ]}>
              {cat.name}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      
      {/* Hunting Indicator */}
      {isHunting && (
        <View style={styles.huntingBanner}>
          <View style={styles.huntingDot} />
          <Text style={styles.huntingText}>
            🟢 HUNTING: HackerNews • GitHub • Reddit • 4chan
          </Text>
        </View>
      )}
      
      {/* Skills Feed */}
      <ScrollView
        style={styles.skillsFeed}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#60a5fa"
          />
        }
      >
        <View style={styles.feedHeader}>
          <Text style={styles.feedTitle}>
            🎯 {filteredSkills.length} Skills
          </Text>
          <Text style={styles.feedSubtitle}>Tap for details & deploy</Text>
        </View>
        
        {filteredSkills.map((skill) => (
          <TouchableOpacity
            key={skill.id}
            style={styles.skillCard}
            onPress={() => openSkillDetail(skill)}
            activeOpacity={0.7}
          >
            <View style={styles.skillCardHeader}>
              <View style={[styles.riskBadge, { backgroundColor: getRiskColor(skill.riskTier) }]}>
                <Text style={styles.riskBadgeText}>
                  {getRiskEmoji(skill.riskTier)} {getRiskLabel(skill.riskTier)}
                </Text>
              </View>
              <Text style={styles.sourceTag}>{skill.source}</Text>
            </View>
            
            <Text style={styles.skillTitle} numberOfLines={2}>{skill.title}</Text>
            <Text style={styles.skillDesc} numberOfLines={2}>{skill.description}</Text>
            
            <View style={styles.skillFooter}>
              <View style={styles.skillMeta}>
                <Ionicons name="time-outline" size={14} color="#6b7280" />
                <Text style={styles.skillMetaText}>
                  {new Date(skill.huntedAt).toLocaleDateString()}
                </Text>
              </View>
              <View style={styles.viewDetailButton}>
                <Text style={styles.viewDetailText}>Deploy →</Text>
              </View>
            </View>
          </TouchableOpacity>
        ))}
        
        <View style={styles.feedBottom} />
      </ScrollView>
    </View>
  );
  
  // ============ RENDER DETAIL TAB ============
  const renderDetailTab = () => {
    if (!selectedSkill) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="document-outline" size={64} color="#374151" />
          <Text style={styles.emptyTitle}>No skill selected</Text>
          <Text style={styles.emptyHint}>Select a skill from Discover to view details</Text>
        </View>
      );
    }
    
    return (
      <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
        {/* Skill Header */}
        <View style={styles.detailHeader}>
          <View style={[styles.largeBadge, { backgroundColor: getRiskColor(selectedSkill.riskTier) }]}>
            <Text style={styles.largeBadgeText}>
              {getRiskEmoji(selectedSkill.riskTier)} {getRiskLabel(selectedSkill.riskTier)}
            </Text>
          </View>
          <Text style={styles.detailSource}>{selectedSkill.source}</Text>
        </View>
        
        <Text style={styles.detailTitle}>{selectedSkill.title}</Text>
        <Text style={styles.detailDesc}>{selectedSkill.description}</Text>
        
        {/* Revenue Estimate */}
        {deployPackage?.revenue_estimate && (
          <View style={styles.revenueCard}>
            <Text style={styles.cardTitle}>💰 Revenue Potential</Text>
            <View style={styles.revenueRow}>
              <View style={styles.revenueItem}>
                <Text style={styles.revenueValue}>${deployPackage.revenue_estimate.daily_avg}</Text>
                <Text style={styles.revenueLabel}>Per Day</Text>
              </View>
              <View style={styles.revenueItem}>
                <Text style={styles.revenueValue}>${deployPackage.revenue_estimate.monthly_estimate}</Text>
                <Text style={styles.revenueLabel}>Per Month</Text>
              </View>
              <View style={styles.revenueItem}>
                <Text style={styles.revenueCat}>{deployPackage.revenue_estimate.category}</Text>
                <Text style={styles.revenueLabel}>Category</Text>
              </View>
            </View>
          </View>
        )}
        
        {/* Perplexity JSON Export */}
        {deployPackage?.perplexity_json && (
          <View style={styles.exportCard}>
            <Text style={styles.cardTitle}>📋 Perplexity Collection JSON</Text>
            <View style={styles.codeBlock}>
              <Text style={styles.codeText}>
                {JSON.stringify(deployPackage.perplexity_json, null, 2)}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.copyButton}
              onPress={() => copyToClipboard(
                JSON.stringify(deployPackage.perplexity_json, null, 2),
                'perplexity'
              )}
            >
              <Ionicons 
                name={copiedText === 'perplexity' ? 'checkmark' : 'copy-outline'} 
                size={18} 
                color="#60a5fa" 
              />
              <Text style={styles.copyButtonText}>
                {copiedText === 'perplexity' ? 'Copied!' : 'Copy Full JSON'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Claude Prompt */}
        {deployPackage?.perplexity_json?.claude_prompt && (
          <View style={styles.exportCard}>
            <Text style={styles.cardTitle}>🤖 Claude Code Prompt</Text>
            <View style={styles.codeBlock}>
              <Text style={styles.codeText}>
                {deployPackage.perplexity_json.claude_prompt}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.copyButton}
              onPress={() => copyToClipboard(
                deployPackage.perplexity_json.claude_prompt,
                'claude'
              )}
            >
              <Ionicons 
                name={copiedText === 'claude' ? 'checkmark' : 'copy-outline'} 
                size={18} 
                color="#60a5fa" 
              />
              <Text style={styles.copyButtonText}>
                {copiedText === 'claude' ? 'Copied!' : 'Copy Claude Prompt'}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        
        {/* Open Source URL */}
        <TouchableOpacity
          style={styles.openUrlButton}
          onPress={() => openURL(selectedSkill.url)}
        >
          <Ionicons name="open-outline" size={20} color="#fff" />
          <Text style={styles.openUrlText}>Open Source URL</Text>
        </TouchableOpacity>
        
        <View style={styles.feedBottom} />
      </ScrollView>
    );
  };
  
  // ============ RENDER RESEARCH TAB ============
  const renderResearchTab = () => {
    if (!selectedSkill || !researchData) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="flask-outline" size={64} color="#374151" />
          <Text style={styles.emptyTitle}>No research data</Text>
          <Text style={styles.emptyHint}>Select a skill to see related forks & threads</Text>
        </View>
      );
    }
    
    return (
      <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
        <View style={styles.researchHeader}>
          <Text style={styles.researchTitle}>🔬 Research: {researchData.skill}</Text>
          <Text style={styles.researchSubtitle}>
            {researchData.github_forks.length + researchData.reddit_threads.length} items found
          </Text>
        </View>
        
        {/* GitHub Forks */}
        <View style={styles.researchSection}>
          <Text style={styles.sectionTitle}>📁 GitHub Forks & Related</Text>
          {researchData.github_forks.length > 0 ? (
            researchData.github_forks.map((fork, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.researchItem}
                onPress={() => openURL(fork.url)}
              >
                <View style={styles.researchItemHeader}>
                  <Ionicons name="logo-github" size={18} color="#60a5fa" />
                  <Text style={styles.researchItemTitle}>{fork.name}</Text>
                </View>
                <Text style={styles.researchItemDesc} numberOfLines={2}>{fork.description}</Text>
                <View style={styles.researchItemMeta}>
                  <Text style={styles.starCount}>⭐ {fork.stars}</Text>
                </View>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.noResults}>No GitHub forks found</Text>
          )}
        </View>
        
        {/* Reddit Threads */}
        <View style={styles.researchSection}>
          <Text style={styles.sectionTitle}>💬 Reddit Discussions</Text>
          {researchData.reddit_threads.length > 0 ? (
            researchData.reddit_threads.map((thread, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.researchItem}
                onPress={() => openURL(thread.url)}
              >
                <View style={styles.researchItemHeader}>
                  <Ionicons name="logo-reddit" size={18} color="#ff4500" />
                  <Text style={styles.researchItemSubreddit}>r/{thread.subreddit}</Text>
                </View>
                <Text style={styles.researchItemTitle}>{thread.title}</Text>
                <View style={styles.researchItemMeta}>
                  <Text style={styles.scoreCount}>▲ {thread.score}</Text>
                </View>
              </TouchableOpacity>
            ))
          ) : (
            <Text style={styles.noResults}>No Reddit threads found</Text>
          )}
        </View>
        
        {/* EvoSkill Upgrade */}
        {researchData.upgrade && (
          <View style={styles.upgradeCard}>
            <Text style={styles.sectionTitle}>🧬 EvoSkill {researchData.upgrade.version}</Text>
            <Text style={styles.upgradeDesc}>{researchData.upgrade.upgraded_description}</Text>
            
            <Text style={styles.upgradeSubtitle}>Enhancements:</Text>
            {researchData.upgrade.enhancements.map((e, idx) => (
              <View key={idx} style={styles.enhancementItem}>
                <Ionicons name="checkmark-circle" size={16} color="#10b981" />
                <Text style={styles.enhancementText}>{e}</Text>
              </View>
            ))}
            
            <View style={styles.upgradeStats}>
              <View style={styles.upgradeStat}>
                <Text style={styles.upgradeStatLabel}>Grey Potential</Text>
                <Text style={styles.upgradeStatValue}>{researchData.upgrade.grey_potential}</Text>
              </View>
              <View style={styles.upgradeStat}>
                <Text style={styles.upgradeStatLabel}>Money Potential</Text>
                <Text style={styles.upgradeStatValue}>{researchData.upgrade.money_potential}</Text>
              </View>
            </View>
          </View>
        )}
        
        <View style={styles.feedBottom} />
      </ScrollView>
    );
  };
  
  // ============ RENDER DEPLOY TAB ============
  const renderDeployTab = () => {
    if (!selectedSkill || !deployPackage) {
      return (
        <View style={styles.emptyState}>
          <Ionicons name="rocket-outline" size={64} color="#374151" />
          <Text style={styles.emptyTitle}>No deploy package</Text>
          <Text style={styles.emptyHint}>Select a skill to generate deploy config</Text>
        </View>
      );
    }
    
    return (
      <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
        <View style={styles.deployHeader}>
          <Text style={styles.deployTitle}>🚀 Deploy: {deployPackage.skill.title}</Text>
          <View style={[styles.deployBadge, { backgroundColor: getRiskColor(deployPackage.skill.riskTier) }]}>
            <Text style={styles.deployBadgeText}>
              {getRiskEmoji(deployPackage.skill.riskTier)} {getRiskLabel(deployPackage.skill.riskTier)}
            </Text>
          </View>
        </View>
        
        {/* Grey Man Config */}
        <View style={styles.configCard}>
          <Text style={styles.cardTitle}>⚙️ Grey Man Runtime Config</Text>
          
          <View style={styles.configRow}>
            <Text style={styles.configLabel}>Auto-Run</Text>
            <Text style={[
              styles.configValue, 
              deployPackage.grey_man_config.auto_run && { color: '#10b981' }
            ]}>
              {deployPackage.grey_man_config.auto_run ? 'ENABLED' : 'DISABLED'}
            </Text>
          </View>
          
          <View style={styles.configRow}>
            <Text style={styles.configLabel}>Schedule</Text>
            <Text style={styles.configValue}>{deployPackage.grey_man_config.schedule}</Text>
          </View>
          
          <View style={styles.configRow}>
            <Text style={styles.configLabel}>Revenue Tracking</Text>
            <Text style={[
              styles.configValue, 
              deployPackage.grey_man_config.revenue_tracking && { color: '#10b981' }
            ]}>
              {deployPackage.grey_man_config.revenue_tracking ? 'ON' : 'OFF'}
            </Text>
          </View>
        </View>
        
        {/* Revenue Estimate */}
        <View style={styles.revenueEstCard}>
          <Text style={styles.cardTitle}>💰 Revenue Estimate</Text>
          <Text style={styles.bigRevenue}>${deployPackage.revenue_estimate.daily_avg}/day</Text>
          <Text style={styles.monthlyRevenue}>
            ${deployPackage.revenue_estimate.monthly_estimate}/month potential
          </Text>
          <Text style={styles.categoryLabel}>{deployPackage.revenue_estimate.category}</Text>
        </View>
        
        {/* Deploy Instructions */}
        <View style={styles.instructionsCard}>
          <Text style={styles.cardTitle}>📋 Deploy Instructions</Text>
          <View style={styles.instructionStep}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>1</Text></View>
            <Text style={styles.stepText}>Copy Perplexity JSON from Detail tab</Text>
          </View>
          <View style={styles.instructionStep}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>2</Text></View>
            <Text style={styles.stepText}>Create Perplexity Collection</Text>
          </View>
          <View style={styles.instructionStep}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>3</Text></View>
            <Text style={styles.stepText}>Copy Claude prompt for implementation</Text>
          </View>
          <View style={styles.instructionStep}>
            <View style={styles.stepNumber}><Text style={styles.stepNumberText}>4</Text></View>
            <Text style={styles.stepText}>Deploy with Grey Man runtime</Text>
          </View>
        </View>
        
        {/* Deploy Button */}
        <TouchableOpacity
          style={styles.deployButton}
          onPress={() => {
            copyToClipboard(JSON.stringify(deployPackage, null, 2), 'deploy');
          }}
        >
          <Ionicons name="cloud-upload-outline" size={24} color="#fff" />
          <Text style={styles.deployButtonText}>
            {copiedText === 'deploy' ? '✓ Copied Full Package!' : 'Copy Full Deploy Package'}
          </Text>
        </TouchableOpacity>
        
        <View style={styles.feedBottom} />
      </ScrollView>
    );
  };
  
  // ============ RENDER REVENUE TAB ============
  const renderRevenueTab = () => {
    if (!revenueData) {
      return (
        <View style={styles.emptyState}>
          <ActivityIndicator size="large" color="#60a5fa" />
          <Text style={styles.emptyTitle}>Loading revenue data...</Text>
        </View>
      );
    }
    
    return (
      <ScrollView style={styles.tabContent} showsVerticalScrollIndicator={false}>
        <View style={styles.revenueHeader}>
          <Text style={styles.revenueHeaderTitle}>💰 Revenue Dashboard</Text>
          <Text style={styles.revenueHeaderSubtitle}>
            Portfolio potential from {revenueData.total_skills} skills
          </Text>
        </View>
        
        {/* Big Numbers */}
        <View style={styles.bigNumbersCard}>
          <View style={styles.bigNumberItem}>
            <Text style={styles.bigNumber}>${revenueData.total_daily_revenue.toFixed(0)}</Text>
            <Text style={styles.bigNumberLabel}>Per Day</Text>
          </View>
          <View style={styles.bigNumberDivider} />
          <View style={styles.bigNumberItem}>
            <Text style={styles.bigNumber}>${revenueData.total_monthly_revenue.toFixed(0)}</Text>
            <Text style={styles.bigNumberLabel}>Per Month</Text>
          </View>
          <View style={styles.bigNumberDivider} />
          <View style={styles.bigNumberItem}>
            <Text style={styles.bigNumber}>${revenueData.total_yearly_revenue.toFixed(0)}</Text>
            <Text style={styles.bigNumberLabel}>Per Year</Text>
          </View>
        </View>
        
        {/* Breakdown by Tier */}
        <View style={styles.breakdownCard}>
          <Text style={styles.cardTitle}>📊 Revenue by Tier</Text>
          
          <View style={styles.breakdownRow}>
            <View style={styles.breakdownLeft}>
              <View style={[styles.tierDot, { backgroundColor: '#ef4444' }]} />
              <Text style={styles.breakdownTierName}>🔴 Power User</Text>
            </View>
            <View style={styles.breakdownRight}>
              <Text style={styles.breakdownCount}>{revenueData.breakdown.red.count} skills</Text>
              <Text style={styles.breakdownValue}>${revenueData.breakdown.red.daily}/day</Text>
            </View>
          </View>
          
          <View style={styles.breakdownRow}>
            <View style={styles.breakdownLeft}>
              <View style={[styles.tierDot, { backgroundColor: '#f59e0b' }]} />
              <Text style={styles.breakdownTierName}>🟡 Experimental</Text>
            </View>
            <View style={styles.breakdownRight}>
              <Text style={styles.breakdownCount}>{revenueData.breakdown.yellow.count} skills</Text>
              <Text style={styles.breakdownValue}>${revenueData.breakdown.yellow.daily}/day</Text>
            </View>
          </View>
          
          <View style={styles.breakdownRow}>
            <View style={styles.breakdownLeft}>
              <View style={[styles.tierDot, { backgroundColor: '#10b981' }]} />
              <Text style={styles.breakdownTierName}>🟢 Vanilla</Text>
            </View>
            <View style={styles.breakdownRight}>
              <Text style={styles.breakdownCount}>{revenueData.breakdown.green.count} skills</Text>
              <Text style={styles.breakdownValue}>${revenueData.breakdown.green.daily}/day</Text>
            </View>
          </View>
        </View>
        
        {/* Top Earners */}
        <View style={styles.topEarnersCard}>
          <Text style={styles.cardTitle}>🏆 Top 5 Earners</Text>
          {revenueData.top_earners.map((earner, idx) => (
            <View key={idx} style={styles.earnerRow}>
              <Text style={styles.earnerRank}>#{idx + 1}</Text>
              <View style={styles.earnerInfo}>
                <Text style={styles.earnerName} numberOfLines={1}>{earner.skill_name}</Text>
                <Text style={styles.earnerCategory}>{earner.category}</Text>
              </View>
              <View style={styles.earnerValue}>
                <Text style={styles.earnerDailyValue}>${earner.daily_avg}/day</Text>
                <View style={[styles.earnerTierBadge, { backgroundColor: getRiskColor(earner.tier) }]}>
                  <Text style={styles.earnerTierText}>{getRiskEmoji(earner.tier)}</Text>
                </View>
              </View>
            </View>
          ))}
        </View>
        
        <View style={styles.feedBottom} />
      </ScrollView>
    );
  };

  // ============ RENDER TAB CONTENT ============
  const renderTabContent = () => {
    switch (activeTab) {
      case 'discover': return renderDiscoverTab();
      case 'detail': return renderDetailTab();
      case 'research': return renderResearchTab();
      case 'deploy': return renderDeployTab();
      case 'revenue': return renderRevenueTab();
      default: return renderDiscoverTab();
    }
  };

  // ============ MAIN RENDER ============
  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0c0c0c" />
      
      {/* Loading Overlay */}
      {isLoading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#60a5fa" />
          <Text style={styles.loadingText}>Loading skills...</Text>
        </View>
      )}
      
      {/* Tab Content */}
      {renderTabContent()}
      
      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'discover' && styles.tabItemActive]}
          onPress={() => setActiveTab('discover')}
        >
          <Ionicons 
            name={activeTab === 'discover' ? 'telescope' : 'telescope-outline'} 
            size={24} 
            color={activeTab === 'discover' ? '#60a5fa' : '#6b7280'} 
          />
          <Text style={[styles.tabText, activeTab === 'discover' && styles.tabTextActive]}>
            Discover
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'detail' && styles.tabItemActive]}
          onPress={() => setActiveTab('detail')}
        >
          <Ionicons 
            name={activeTab === 'detail' ? 'document-text' : 'document-text-outline'} 
            size={24} 
            color={activeTab === 'detail' ? '#60a5fa' : '#6b7280'} 
          />
          <Text style={[styles.tabText, activeTab === 'detail' && styles.tabTextActive]}>
            Detail
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'research' && styles.tabItemActive]}
          onPress={() => setActiveTab('research')}
        >
          <Ionicons 
            name={activeTab === 'research' ? 'flask' : 'flask-outline'} 
            size={24} 
            color={activeTab === 'research' ? '#60a5fa' : '#6b7280'} 
          />
          <Text style={[styles.tabText, activeTab === 'research' && styles.tabTextActive]}>
            Research
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'deploy' && styles.tabItemActive]}
          onPress={() => setActiveTab('deploy')}
        >
          <Ionicons 
            name={activeTab === 'deploy' ? 'rocket' : 'rocket-outline'} 
            size={24} 
            color={activeTab === 'deploy' ? '#60a5fa' : '#6b7280'} 
          />
          <Text style={[styles.tabText, activeTab === 'deploy' && styles.tabTextActive]}>
            Deploy
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'revenue' && styles.tabItemActive]}
          onPress={() => setActiveTab('revenue')}
        >
          <Ionicons 
            name={activeTab === 'revenue' ? 'cash' : 'cash-outline'} 
            size={24} 
            color={activeTab === 'revenue' ? '#10b981' : '#6b7280'} 
          />
          <Text style={[styles.tabText, activeTab === 'revenue' && { color: '#10b981' }]}>
            Revenue
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ============ STYLES ============
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0c0c0c',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(12, 12, 12, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
  loadingText: {
    color: '#fff',
    marginTop: 12,
    fontSize: 16,
  },
  
  // Tab Bar
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    paddingTop: 8,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
  },
  tabItemActive: {},
  tabText: {
    fontSize: 10,
    color: '#6b7280',
    marginTop: 2,
  },
  tabTextActive: {
    color: '#60a5fa',
  },
  
  // Tab Content
  tabContent: {
    flex: 1,
    paddingTop: 50,
    paddingHorizontal: 16,
  },
  
  // Discover Tab
  discoverHeader: {
    marginBottom: 16,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
  },
  versionBadge: {
    backgroundColor: '#10b981',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    fontSize: 12,
    color: '#fff',
    fontWeight: '700',
    overflow: 'hidden',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#9ca3af',
    marginTop: 4,
  },
  
  // Hunt Row
  huntRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  huntInputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1f1f1f',
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  huntInput: {
    flex: 1,
    height: 48,
    color: '#fff',
    fontSize: 15,
  },
  huntButton: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 20,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  huntButtonActive: {
    opacity: 0.7,
  },
  huntButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  
  // Category Pills
  categoryScroll: {
    maxHeight: 40,
    marginBottom: 12,
  },
  categoryContainer: {
    gap: 8,
    paddingRight: 16,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1f1f1f',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  categoryText: {
    color: '#9ca3af',
    fontSize: 13,
    fontWeight: '600',
  },
  
  // Hunting Banner
  huntingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#064e3b',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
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
    fontSize: 13,
    fontWeight: '600',
  },
  
  // Skills Feed
  skillsFeed: {
    flex: 1,
  },
  feedHeader: {
    marginBottom: 12,
  },
  feedTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
  },
  feedSubtitle: {
    fontSize: 12,
    color: '#6b7280',
  },
  feedBottom: {
    height: 40,
  },
  
  // Skill Card
  skillCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  skillCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  riskBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  riskBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  sourceTag: {
    color: '#60a5fa',
    fontSize: 12,
    fontWeight: '600',
  },
  skillTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 6,
  },
  skillDesc: {
    fontSize: 14,
    color: '#9ca3af',
    lineHeight: 20,
    marginBottom: 12,
  },
  skillFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
  },
  skillMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  skillMetaText: {
    color: '#6b7280',
    fontSize: 12,
  },
  viewDetailButton: {
    backgroundColor: '#1e3a8a',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  viewDetailText: {
    color: '#60a5fa',
    fontSize: 13,
    fontWeight: '600',
  },
  
  // Empty State
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  emptyTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
  },
  emptyHint: {
    color: '#6b7280',
    fontSize: 14,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
  
  // Detail Tab
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  largeBadge: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  largeBadgeText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  detailSource: {
    color: '#60a5fa',
    fontSize: 14,
    fontWeight: '600',
  },
  detailTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 12,
  },
  detailDesc: {
    fontSize: 15,
    color: '#d1d5db',
    lineHeight: 22,
    marginBottom: 20,
  },
  
  // Revenue Card
  revenueCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  revenueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  revenueItem: {
    alignItems: 'center',
  },
  revenueValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#10b981',
  },
  revenueLabel: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 4,
  },
  revenueCat: {
    fontSize: 14,
    fontWeight: '600',
    color: '#60a5fa',
  },
  
  // Export Card
  exportCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  codeBlock: {
    backgroundColor: '#0d0d0d',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    maxHeight: 200,
    overflow: 'hidden',
  },
  codeText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 11,
    color: '#9ca3af',
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1e3a8a',
    padding: 12,
    borderRadius: 10,
  },
  copyButtonText: {
    color: '#60a5fa',
    fontSize: 14,
    fontWeight: '600',
  },
  openUrlButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#374151',
    padding: 14,
    borderRadius: 12,
  },
  openUrlText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  
  // Research Tab
  researchHeader: {
    marginBottom: 20,
  },
  researchTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
  },
  researchSubtitle: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
  },
  researchSection: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  researchItem: {
    backgroundColor: '#1f1f1f',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  researchItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  researchItemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    flex: 1,
  },
  researchItemSubreddit: {
    fontSize: 12,
    color: '#ff4500',
    fontWeight: '600',
  },
  researchItemDesc: {
    fontSize: 13,
    color: '#9ca3af',
    marginBottom: 8,
  },
  researchItemMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  starCount: {
    fontSize: 12,
    color: '#fbbf24',
  },
  scoreCount: {
    fontSize: 12,
    color: '#ff4500',
  },
  noResults: {
    color: '#6b7280',
    fontSize: 14,
    fontStyle: 'italic',
  },
  
  // Upgrade Card
  upgradeCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  upgradeDesc: {
    fontSize: 14,
    color: '#d1d5db',
    marginBottom: 12,
    lineHeight: 20,
  },
  upgradeSubtitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9ca3af',
    marginBottom: 8,
  },
  enhancementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  enhancementText: {
    fontSize: 13,
    color: '#d1d5db',
    flex: 1,
  },
  upgradeStats: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#2a2a2a',
  },
  upgradeStat: {
    flex: 1,
  },
  upgradeStatLabel: {
    fontSize: 12,
    color: '#6b7280',
  },
  upgradeStatValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#10b981',
    marginTop: 4,
  },
  
  // Deploy Tab
  deployHeader: {
    marginBottom: 20,
  },
  deployTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 8,
  },
  deployBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  deployBadgeText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
  },
  configCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  configRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a2a',
  },
  configLabel: {
    fontSize: 14,
    color: '#9ca3af',
  },
  configValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  revenueEstCard: {
    backgroundColor: '#064e3b',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    alignItems: 'center',
  },
  bigRevenue: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#10b981',
  },
  monthlyRevenue: {
    fontSize: 16,
    color: '#6ee7b7',
    marginTop: 4,
  },
  categoryLabel: {
    fontSize: 14,
    color: '#9ca3af',
    marginTop: 8,
  },
  instructionsCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  instructionStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#1e3a8a',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepNumberText: {
    color: '#60a5fa',
    fontSize: 14,
    fontWeight: '700',
  },
  stepText: {
    flex: 1,
    fontSize: 14,
    color: '#d1d5db',
  },
  deployButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#10b981',
    padding: 16,
    borderRadius: 14,
  },
  deployButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  
  // Revenue Tab
  revenueHeader: {
    marginBottom: 20,
  },
  revenueHeaderTitle: {
    fontSize: 26,
    fontWeight: 'bold',
    color: '#fff',
  },
  revenueHeaderSubtitle: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 4,
  },
  bigNumbersCard: {
    flexDirection: 'row',
    backgroundColor: '#064e3b',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
  },
  bigNumberItem: {
    flex: 1,
    alignItems: 'center',
  },
  bigNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#10b981',
  },
  bigNumberLabel: {
    fontSize: 12,
    color: '#6ee7b7',
    marginTop: 4,
  },
  bigNumberDivider: {
    width: 1,
    backgroundColor: '#0d9488',
    marginHorizontal: 10,
  },
  breakdownCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  breakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a2a',
  },
  breakdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tierDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  breakdownTierName: {
    fontSize: 14,
    color: '#fff',
    fontWeight: '500',
  },
  breakdownRight: {
    alignItems: 'flex-end',
  },
  breakdownCount: {
    fontSize: 12,
    color: '#6b7280',
  },
  breakdownValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#10b981',
  },
  topEarnersCard: {
    backgroundColor: '#1f1f1f',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#2a2a2a',
  },
  earnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#2a2a2a',
  },
  earnerRank: {
    width: 30,
    fontSize: 14,
    fontWeight: '700',
    color: '#fbbf24',
  },
  earnerInfo: {
    flex: 1,
    marginRight: 10,
  },
  earnerName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  earnerCategory: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 2,
  },
  earnerValue: {
    alignItems: 'flex-end',
    flexDirection: 'row',
    gap: 8,
  },
  earnerDailyValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#10b981',
  },
  earnerTierBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  earnerTierText: {
    fontSize: 12,
  },
});

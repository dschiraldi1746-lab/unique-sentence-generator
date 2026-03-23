import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StatusBar,
  Dimensions,
  RefreshControl,
  Animated,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

const API_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// ============ v6 3-TAP MONEY MACHINE ============

interface Skill {
  id: string;
  title: string;
  description: string;
  source: string;
  riskTier: string;
  huntedAt: string;
}

interface Deployment {
  id: string;
  skill_id: string;
  skill_name: string;
  riskTier: string;
  hourly_revenue: number;
  daily_revenue: number;
  deployed_at: string;
}

interface LiveEarnings {
  deployed_count: number;
  total_hourly_rate: number;
  total_daily_rate: number;
  total_earned_simulated: number;
  deployments: Deployment[];
}

export default function MoneyMachineV6() {
  // ============ STATE ============
  const [screen, setScreen] = useState<'home' | 'detail' | 'portfolio'>('home');
  const [skills, setSkills] = useState<Skill[]>([]);
  const [topSkill, setTopSkill] = useState<Skill | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<Skill | null>(null);
  const [liveEarnings, setLiveEarnings] = useState<LiveEarnings | null>(null);
  const [mutants, setMutants] = useState<any[]>([]);
  
  const [isLoading, setIsLoading] = useState(true);
  const [isDeploying, setIsDeploying] = useState(false);
  const [deploySuccess, setDeploySuccess] = useState(false);
  
  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const earnTickerAnim = useRef(new Animated.Value(0)).current;
  
  // ============ ANIMATIONS ============
  useEffect(() => {
    // Pulse for live indicator
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.3, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    ).start();
  }, []);
  
  // ============ DATA LOADING ============
  useEffect(() => {
    loadInitialData();
    // Refresh live earnings every 15 seconds
    const interval = setInterval(loadLiveEarnings, 15000);
    return () => clearInterval(interval);
  }, []);
  
  const loadInitialData = async () => {
    setIsLoading(true);
    await Promise.all([
      loadTopSkill(),
      loadSkills(),
      loadLiveEarnings(),
      loadMutants(),
    ]);
    setIsLoading(false);
  };
  
  const loadTopSkill = async () => {
    try {
      const res = await fetch(`${API_URL}/api/rankings/top`);
      const data = await res.json();
      if (data.top_10?.[0]) {
        // Get full skill details
        const skillRes = await fetch(`${API_URL}/api/hunt/results?limit=100`);
        const skills = await skillRes.json();
        const top = skills.find((s: Skill) => s.id === data.top_10[0].skill_id);
        setTopSkill(top || skills[0]);
      }
    } catch (e) {
      console.error('Error loading top skill:', e);
    }
  };
  
  const loadSkills = async () => {
    try {
      const res = await fetch(`${API_URL}/api/hunt/results?limit=50`);
      const data = await res.json();
      setSkills(data);
    } catch (e) {
      console.error('Error loading skills:', e);
    }
  };
  
  const loadLiveEarnings = async () => {
    try {
      const res = await fetch(`${API_URL}/api/live/earnings`);
      const data = await res.json();
      setLiveEarnings(data.earnings);
    } catch (e) {
      console.error('Error loading earnings:', e);
    }
  };
  
  const loadMutants = async () => {
    try {
      const res = await fetch(`${API_URL}/api/mutants`);
      const data = await res.json();
      setMutants(data.mutants || []);
    } catch (e) {
      console.error('Error loading mutants:', e);
    }
  };
  
  // ============ ACTIONS ============
  const deploySkill = async (skillId: string) => {
    setIsDeploying(true);
    try {
      const res = await fetch(`${API_URL}/api/deploy/${skillId}`, { method: 'POST' });
      const data = await res.json();
      
      if (data.status === 'deployed' || data.status === 'already_deployed') {
        setDeploySuccess(true);
        await loadLiveEarnings();
        setTimeout(() => {
          setDeploySuccess(false);
          setScreen('portfolio');
        }, 1500);
      }
    } catch (e) {
      console.error('Deploy error:', e);
    } finally {
      setIsDeploying(false);
    }
  };
  
  const openDetail = (skill: Skill) => {
    setSelectedSkill(skill);
    setScreen('detail');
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
  
  const getRiskLabel = (tier: string) => {
    switch (tier) {
      case 'red': return '🔴 POWER';
      case 'yellow': return '🟡 EXPERIMENTAL';
      case 'green': return '🟢 VANILLA';
      default: return '⚪ UNKNOWN';
    }
  };

  // ============ SCREEN 1: HOME ============
  const renderHome = () => (
    <ScrollView 
      style={styles.screenContainer}
      contentContainerStyle={styles.homeContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Live Earnings Header */}
      {liveEarnings && liveEarnings.deployed_count > 0 && (
        <TouchableOpacity 
          style={styles.liveHeader}
          onPress={() => setScreen('portfolio')}
        >
          <LinearGradient
            colors={['rgba(239, 68, 68, 0.25)', 'rgba(220, 38, 38, 0.15)']}
            style={styles.liveHeaderGradient}
          >
            <Animated.View style={[styles.liveDot, { transform: [{ scale: pulseAnim }] }]} />
            <View style={styles.liveInfo}>
              <Text style={styles.liveLabel}>🔴 LIVE EARNINGS</Text>
              <Text style={styles.liveAmount}>${liveEarnings.total_earned_simulated?.toFixed(2)}</Text>
            </View>
            <View style={styles.liveRate}>
              <Text style={styles.liveRateValue}>${liveEarnings.total_hourly_rate}/hr</Text>
              <Text style={styles.liveRateSkills}>{liveEarnings.deployed_count} running</Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
      )}
      
      {/* EARN NOW - Main CTA */}
      <View style={styles.earnNowSection}>
        <Text style={styles.earnNowTitle}>🚀 Start Earning Now</Text>
        <Text style={styles.earnNowSubtitle}>AI picks the best skill for you</Text>
        
        {topSkill && (
          <TouchableOpacity 
            style={styles.earnNowButton}
            onPress={() => openDetail(topSkill)}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={['#10b981', '#059669']}
              style={styles.earnNowGradient}
            >
              <Text style={styles.earnNowButtonText}>💰 EARN NOW</Text>
              <Text style={styles.earnNowSkillName}>{topSkill.title?.substring(0, 30)}...</Text>
            </LinearGradient>
          </TouchableOpacity>
        )}
      </View>
      
      {/* Mutant Super-Skills */}
      {mutants.length > 0 && (
        <View style={styles.mutantsSection}>
          <Text style={styles.sectionTitle}>🧬 Mutant Super-Skills</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {mutants.map((m, i) => (
              <TouchableOpacity 
                key={i} 
                style={styles.mutantCard}
                onPress={() => {
                  // Find a skill to deploy for mutant
                  if (skills.length > 0) openDetail(skills[0]);
                }}
              >
                <LinearGradient
                  colors={['rgba(139, 92, 246, 0.3)', 'rgba(124, 58, 237, 0.2)']}
                  style={styles.mutantGradient}
                >
                  <Text style={styles.mutantBadge}>🧬 MUTANT</Text>
                  <Text style={styles.mutantName} numberOfLines={2}>{m.name}</Text>
                  <Text style={styles.mutantRevenue}>${m.dailyRevenue}/day</Text>
                  <Text style={styles.mutantBoost}>{m.revenueMultiplier}x boost</Text>
                </LinearGradient>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
      
      {/* Browse Skills */}
      <View style={styles.browseSection}>
        <Text style={styles.sectionTitle}>📊 Browse {skills.length} Skills</Text>
        {skills.slice(0, 6).map((skill) => (
          <TouchableOpacity 
            key={skill.id}
            style={styles.skillRow}
            onPress={() => openDetail(skill)}
          >
            <View style={[styles.tierDot, { backgroundColor: getRiskColor(skill.riskTier) }]} />
            <View style={styles.skillRowInfo}>
              <Text style={styles.skillRowTitle} numberOfLines={1}>{skill.title}</Text>
              <Text style={styles.skillRowSource}>{skill.source}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#6b7280" />
          </TouchableOpacity>
        ))}
        
        {skills.length > 6 && (
          <Text style={styles.moreSkills}>+ {skills.length - 6} more skills</Text>
        )}
      </View>
    </ScrollView>
  );

  // ============ SCREEN 2: DETAIL (1-TAP DEPLOY) ============
  const renderDetail = () => {
    if (!selectedSkill) return null;
    
    return (
      <View style={styles.screenContainer}>
        {/* Back Button */}
        <TouchableOpacity 
          style={styles.backButton}
          onPress={() => setScreen('home')}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        
        <ScrollView 
          style={styles.detailScroll}
          contentContainerStyle={styles.detailContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Skill Header */}
          <View style={[styles.detailBadge, { backgroundColor: getRiskColor(selectedSkill.riskTier) }]}>
            <Text style={styles.detailBadgeText}>{getRiskLabel(selectedSkill.riskTier)}</Text>
          </View>
          
          <Text style={styles.detailTitle}>{selectedSkill.title}</Text>
          <Text style={styles.detailSource}>{selectedSkill.source}</Text>
          <Text style={styles.detailDesc}>{selectedSkill.description}</Text>
          
          {/* Revenue Estimate */}
          <View style={styles.revenueEstimate}>
            <LinearGradient
              colors={['rgba(16, 185, 129, 0.2)', 'rgba(5, 150, 105, 0.1)']}
              style={styles.revenueGradient}
            >
              <Text style={styles.revenueLabel}>💰 Estimated Revenue</Text>
              <Text style={styles.revenueAmount}>
                ${selectedSkill.riskTier === 'red' ? '28.50' : selectedSkill.riskTier === 'yellow' ? '11.50' : '4.50'}/day
              </Text>
              <Text style={styles.revenueHourly}>
                ≈ ${selectedSkill.riskTier === 'red' ? '1.19' : selectedSkill.riskTier === 'yellow' ? '0.48' : '0.19'}/hr
              </Text>
            </LinearGradient>
          </View>
          
          {/* 1-TAP DEPLOY BUTTON */}
          <TouchableOpacity 
            style={[styles.deployButton, isDeploying && styles.deployButtonDisabled]}
            onPress={() => deploySkill(selectedSkill.id)}
            disabled={isDeploying}
          >
            <LinearGradient
              colors={deploySuccess ? ['#10b981', '#059669'] : ['#3b82f6', '#2563eb']}
              style={styles.deployGradient}
            >
              {isDeploying ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : deploySuccess ? (
                <>
                  <Ionicons name="checkmark-circle" size={28} color="#fff" />
                  <Text style={styles.deployText}>✓ DEPLOYED!</Text>
                </>
              ) : (
                <>
                  <Ionicons name="rocket" size={28} color="#fff" />
                  <Text style={styles.deployText}>1-TAP DEPLOY</Text>
                  <Text style={styles.deploySubtext}>Start earning now</Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  };

  // ============ SCREEN 3: PORTFOLIO ============
  const renderPortfolio = () => (
    <View style={styles.screenContainer}>
      {/* Back Button */}
      <TouchableOpacity 
        style={styles.backButton}
        onPress={() => setScreen('home')}
      >
        <Ionicons name="arrow-back" size={24} color="#fff" />
        <Text style={styles.backText}>Back</Text>
      </TouchableOpacity>
      
      <ScrollView 
        style={styles.portfolioScroll}
        contentContainerStyle={styles.portfolioContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl 
            refreshing={false} 
            onRefresh={loadLiveEarnings}
            tintColor="#10b981"
          />
        }
      >
        <Text style={styles.portfolioTitle}>💼 My Portfolio</Text>
        
        {/* Live Earnings Summary */}
        {liveEarnings && (
          <View style={styles.portfolioSummary}>
            <LinearGradient
              colors={['rgba(16, 185, 129, 0.25)', 'rgba(5, 150, 105, 0.15)']}
              style={styles.summaryGradient}
            >
              <View style={styles.summaryRow}>
                <Animated.View style={[styles.liveDotLarge, { transform: [{ scale: pulseAnim }] }]} />
                <Text style={styles.summaryLabel}>LIVE EARNINGS</Text>
              </View>
              
              <Text style={styles.summaryAmount}>
                ${liveEarnings.total_earned_simulated?.toFixed(2)}
              </Text>
              
              <View style={styles.summaryRates}>
                <View style={styles.rateItem}>
                  <Text style={styles.rateValue}>${liveEarnings.total_hourly_rate}</Text>
                  <Text style={styles.rateLabel}>per hour</Text>
                </View>
                <View style={styles.rateDivider} />
                <View style={styles.rateItem}>
                  <Text style={styles.rateValue}>${liveEarnings.total_daily_rate}</Text>
                  <Text style={styles.rateLabel}>per day</Text>
                </View>
                <View style={styles.rateDivider} />
                <View style={styles.rateItem}>
                  <Text style={styles.rateValue}>{liveEarnings.deployed_count}</Text>
                  <Text style={styles.rateLabel}>skills</Text>
                </View>
              </View>
            </LinearGradient>
          </View>
        )}
        
        {/* Deployed Skills */}
        <Text style={styles.deployedTitle}>🚀 Running Skills</Text>
        
        {liveEarnings?.deployments?.map((dep, i) => (
          <View key={i} style={styles.deployedCard}>
            <View style={[styles.tierDot, { backgroundColor: getRiskColor(dep.riskTier) }]} />
            <View style={styles.deployedInfo}>
              <Text style={styles.deployedName} numberOfLines={1}>{dep.skill_name}</Text>
              <Text style={styles.deployedTime}>
                Running since {new Date(dep.deployed_at).toLocaleDateString()}
              </Text>
            </View>
            <View style={styles.deployedRevenue}>
              <Text style={styles.deployedRate}>${dep.hourly_revenue}/hr</Text>
              <Text style={styles.deployedDaily}>${dep.daily_revenue}/day</Text>
            </View>
          </View>
        ))}
        
        {(!liveEarnings || liveEarnings.deployed_count === 0) && (
          <View style={styles.emptyPortfolio}>
            <Ionicons name="wallet-outline" size={48} color="#374151" />
            <Text style={styles.emptyText}>No skills deployed yet</Text>
            <TouchableOpacity 
              style={styles.emptyButton}
              onPress={() => setScreen('home')}
            >
              <Text style={styles.emptyButtonText}>Deploy your first skill →</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );

  // ============ MAIN RENDER ============
  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <LinearGradient colors={['#0f172a', '#1e293b']} style={styles.loadingGradient}>
          <ActivityIndicator size="large" color="#10b981" />
          <Text style={styles.loadingText}>💰 Loading Money Machine...</Text>
        </LinearGradient>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" />
      
      <LinearGradient colors={['#0f172a', '#1e293b']} style={styles.background}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle}>💰 Money Machine</Text>
          <View style={styles.versionBadge}>
            <Text style={styles.versionText}>v6</Text>
          </View>
        </View>
        
        {/* Screens */}
        {screen === 'home' && renderHome()}
        {screen === 'detail' && renderDetail()}
        {screen === 'portfolio' && renderPortfolio()}
        
        {/* Bottom Nav */}
        <View style={styles.bottomNav}>
          <TouchableOpacity 
            style={[styles.navItem, screen === 'home' && styles.navItemActive]}
            onPress={() => setScreen('home')}
          >
            <Ionicons 
              name={screen === 'home' ? 'home' : 'home-outline'} 
              size={24} 
              color={screen === 'home' ? '#10b981' : '#6b7280'} 
            />
            <Text style={[styles.navText, screen === 'home' && styles.navTextActive]}>Home</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.navItem, screen === 'portfolio' && styles.navItemActive]}
            onPress={() => setScreen('portfolio')}
          >
            <Ionicons 
              name={screen === 'portfolio' ? 'wallet' : 'wallet-outline'} 
              size={24} 
              color={screen === 'portfolio' ? '#10b981' : '#6b7280'} 
            />
            <Text style={[styles.navText, screen === 'portfolio' && styles.navTextActive]}>Portfolio</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </View>
  );
}

// ============ STYLES ============
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  background: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
  },
  loadingGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#fff',
    fontSize: 18,
    marginTop: 16,
    fontWeight: '600',
  },
  
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 50,
    paddingBottom: 16,
    gap: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  versionBadge: {
    backgroundColor: '#10b981',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  versionText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  
  // Screen Container
  screenContainer: {
    flex: 1,
  },
  homeContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  
  // Live Header
  liveHeader: {
    marginBottom: 20,
    borderRadius: 16,
    overflow: 'hidden',
  },
  liveHeaderGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  liveDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#ef4444',
    marginRight: 12,
  },
  liveInfo: {
    flex: 1,
  },
  liveLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ef4444',
  },
  liveAmount: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  liveRate: {
    alignItems: 'flex-end',
  },
  liveRateValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#10b981',
  },
  liveRateSkills: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
  },
  
  // Earn Now Section
  earnNowSection: {
    marginBottom: 24,
    alignItems: 'center',
  },
  earnNowTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  earnNowSubtitle: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 20,
  },
  earnNowButton: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
  },
  earnNowGradient: {
    paddingVertical: 24,
    paddingHorizontal: 20,
    alignItems: 'center',
    borderRadius: 20,
  },
  earnNowButtonText: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  earnNowSkillName: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
  },
  
  // Mutants Section
  mutantsSection: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  mutantCard: {
    width: 160,
    marginRight: 12,
    borderRadius: 16,
    overflow: 'hidden',
  },
  mutantGradient: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)',
  },
  mutantBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: '#a78bfa',
    marginBottom: 6,
  },
  mutantName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 8,
    lineHeight: 17,
  },
  mutantRevenue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#10b981',
  },
  mutantBoost: {
    fontSize: 11,
    color: '#a78bfa',
  },
  
  // Browse Section
  browseSection: {
    marginBottom: 24,
  },
  skillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(31, 41, 55, 0.6)',
    padding: 14,
    borderRadius: 12,
    marginBottom: 8,
  },
  tierDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 12,
  },
  skillRowInfo: {
    flex: 1,
  },
  skillRowTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  skillRowSource: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
  },
  moreSkills: {
    textAlign: 'center',
    color: '#60a5fa',
    fontSize: 14,
    marginTop: 8,
  },
  
  // Back Button
  backButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  backText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  
  // Detail Screen
  detailScroll: {
    flex: 1,
  },
  detailContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  detailBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginBottom: 12,
  },
  detailBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  detailTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 6,
  },
  detailSource: {
    fontSize: 14,
    color: '#60a5fa',
    marginBottom: 12,
  },
  detailDesc: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.7)',
    lineHeight: 22,
    marginBottom: 20,
  },
  revenueEstimate: {
    marginBottom: 24,
    borderRadius: 16,
    overflow: 'hidden',
  },
  revenueGradient: {
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    alignItems: 'center',
  },
  revenueLabel: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 4,
  },
  revenueAmount: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#10b981',
  },
  revenueHourly: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 4,
  },
  deployButton: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  deployButtonDisabled: {
    opacity: 0.7,
  },
  deployGradient: {
    paddingVertical: 20,
    alignItems: 'center',
    borderRadius: 20,
  },
  deployText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginTop: 4,
  },
  deploySubtext: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.7)',
  },
  
  // Portfolio Screen
  portfolioScroll: {
    flex: 1,
  },
  portfolioContent: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  portfolioTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 16,
  },
  portfolioSummary: {
    marginBottom: 24,
    borderRadius: 20,
    overflow: 'hidden',
  },
  summaryGradient: {
    padding: 24,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    alignItems: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  liveDotLarge: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#10b981',
    marginRight: 8,
  },
  summaryLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#10b981',
  },
  summaryAmount: {
    fontSize: 42,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 16,
  },
  summaryRates: {
    flexDirection: 'row',
    width: '100%',
    justifyContent: 'space-around',
  },
  rateItem: {
    alignItems: 'center',
  },
  rateValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  rateLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 2,
  },
  rateDivider: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  deployedTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 12,
  },
  deployedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(31, 41, 55, 0.6)',
    padding: 16,
    borderRadius: 14,
    marginBottom: 10,
  },
  deployedInfo: {
    flex: 1,
    marginLeft: 12,
  },
  deployedName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  deployedTime: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
    marginTop: 2,
  },
  deployedRevenue: {
    alignItems: 'flex-end',
  },
  deployedRate: {
    fontSize: 16,
    fontWeight: '700',
    color: '#10b981',
  },
  deployedDaily: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.5)',
  },
  emptyPortfolio: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 16,
    color: '#6b7280',
    marginTop: 12,
    marginBottom: 16,
  },
  emptyButton: {
    backgroundColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
  },
  emptyButtonText: {
    color: '#10b981',
    fontSize: 14,
    fontWeight: '600',
  },
  
  // Bottom Nav
  bottomNav: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    paddingTop: 12,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
  },
  navItemActive: {},
  navText: {
    fontSize: 12,
    color: '#6b7280',
    marginTop: 4,
  },
  navTextActive: {
    color: '#10b981',
  },
});
